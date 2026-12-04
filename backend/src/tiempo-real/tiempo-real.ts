import { INestApplicationContext, Logger, Module } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { IoAdapter } from '@nestjs/platform-socket.io';
import {
  ConnectedSocket, MessageBody, OnGatewayConnection, SubscribeMessage, WebSocketGateway, WebSocketServer,
} from '@nestjs/websockets';
import { createAdapter } from '@socket.io/redis-adapter';
import { createClient } from 'redis';
import { Server, ServerOptions, Socket } from 'socket.io';
import { AutenticacionModule, AutenticacionService, UsuarioToken } from '../autenticacion/autenticacion';
import { Rol } from '../dominio/reglas-subasta';
import {
  EVENTO_NOTIFICACION, EVENTO_PUJA_ACEPTADA, EVENTO_SUBASTA_ESTADO,
  NotificacionEvento, PujaAceptadaEvento, SubastaEstadoEvento,
} from '../infraestructura/eventos';
import { MotorPujasService, SubastasModule, SubastasService } from '../subastas/subastas';

const salaSubasta = (id: number) => `subasta:${id}`;
const salaUsuario = (id: number) => `usuario:${id}`;

/**
 * Gateway WebSocket: autentica el token en el handshake, administra salas por subasta
 * y por usuario, recibe pujas y difunde los eventos de dominio a los clientes.
 */
@WebSocketGateway({ cors: { origin: true, credentials: true } })
export class SubastasGateway implements OnGatewayConnection {
  @WebSocketServer() servidor!: Server;
  private readonly log = new Logger('Gateway');

  constructor(
    private readonly auth: AutenticacionService,
    private readonly motor: MotorPujasService,
    private readonly subastas: SubastasService,
  ) {}

  handleConnection(cliente: Socket) {
    const token = (cliente.handshake.auth?.token as string) || '';
    if (!token) return; // espectador anónimo: solo puede observar
    try {
      const u = this.auth.verificar(token);
      cliente.data.usuario = u;
      cliente.join(salaUsuario(u.id));
    } catch {
      cliente.emit('error_autenticacion', { mensaje: 'Token inválido o expirado.' });
      cliente.disconnect(true);
    }
  }

  /** Unirse a la sala de una subasta; devuelve el estado vigente (resincronización tras reconexión). */
  @SubscribeMessage('unirse')
  async unirse(@ConnectedSocket() c: Socket, @MessageBody() datos: { subastaId: number }) {
    const id = Number(datos?.subastaId);
    if (!Number.isInteger(id)) return { ok: false, mensaje: 'Subasta inválida.' };
    await c.join(salaSubasta(id));
    try {
      return { ok: true, subasta: await this.subastas.detalle(id) };
    } catch {
      return { ok: false, mensaje: 'Subasta no encontrada.' };
    }
  }

  @SubscribeMessage('salir')
  async salir(@ConnectedSocket() c: Socket, @MessageBody() datos: { subastaId: number }) {
    await c.leave(salaSubasta(Number(datos?.subastaId)));
    return { ok: true };
  }

  @SubscribeMessage('pujar')
  async pujar(@ConnectedSocket() c: Socket, @MessageBody() datos: { subastaId: number; monto: number }) {
    const u = c.data.usuario as UsuarioToken | undefined;
    if (!u) return { aceptada: false, motivo: 'NO_AUTENTICADO', mensaje: 'Debe iniciar sesión para pujar.' };
    if (u.rol === Rol.ADMIN) return { aceptada: false, motivo: 'ROL_NO_PERMITIDO', mensaje: 'Su rol no le permite pujar.' };
    const monto = Math.round(Number(datos?.monto) * 100) / 100;
    if (!Number.isFinite(monto) || monto <= 0) {
      return { aceptada: false, motivo: 'MONTO_INVALIDO', mensaje: 'Monto inválido.' };
    }
    try {
      return await this.motor.pujar(Number(datos.subastaId), u, monto);
    } catch (e: any) {
      return { aceptada: false, motivo: 'ERROR', mensaje: e?.message ?? 'Error al procesar la puja.' };
    }
  }

  @SubscribeMessage('hora')
  hora() {
    return { horaServidor: new Date().toISOString() };
  }

  @OnEvent(EVENTO_PUJA_ACEPTADA)
  difundirPuja(ev: PujaAceptadaEvento) {
    this.servidor.to(salaSubasta(ev.subastaId)).emit('puja_aceptada', ev);
    this.servidor.emit('catalogo_actualizado', {
      subastaId: ev.subastaId, precioActual: ev.precioActual, totalPujas: ev.totalPujas, fechaFin: ev.fechaFin,
    });
  }

  @OnEvent(EVENTO_SUBASTA_ESTADO)
  difundirEstado(ev: SubastaEstadoEvento) {
    this.servidor.to(salaSubasta(ev.subastaId)).emit('estado_subasta', ev);
    this.servidor.emit('catalogo_actualizado', { subastaId: ev.subastaId, estado: ev.estado, fechaFin: ev.fechaFin });
  }

  @OnEvent(EVENTO_NOTIFICACION)
  difundirNotificacion(n: NotificacionEvento) {
    this.servidor.to(salaUsuario(n.usuarioId)).emit('notificacion', n);
  }
}

/** Adaptador Socket.IO con Redis Pub/Sub para difundir eventos entre varias instancias. */
export class RedisIoAdapter extends IoAdapter {
  private constructorAdaptador: ReturnType<typeof createAdapter> | null = null;
  private readonly log = new Logger('RedisIoAdapter');

  constructor(app: INestApplicationContext) {
    super(app);
  }

  async conectar(url: string) {
    const pub = createClient({ url });
    const sub = pub.duplicate();
    pub.on('error', (e) => this.log.error(`Redis: ${e}`));
    sub.on('error', (e) => this.log.error(`Redis: ${e}`));
    await Promise.all([pub.connect(), sub.connect()]);
    this.constructorAdaptador = createAdapter(pub, sub);
    this.log.log(`Difusión entre instancias habilitada (${url})`);
  }

  createIOServer(port: number, options?: ServerOptions) {
    const server = super.createIOServer(port, { ...options, pingInterval: 10000, pingTimeout: 5000 });
    if (this.constructorAdaptador) server.adapter(this.constructorAdaptador);
    return server;
  }
}

@Module({
  imports: [AutenticacionModule, SubastasModule],
  providers: [SubastasGateway],
})
export class TiempoRealModule {}
