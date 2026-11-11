import { Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { AuthService, UsuarioToken } from '../auth/auth.service';
import { MotorPujasService } from '../pujas/motor-pujas.service';
import { SubastasService } from '../subastas/subastas.service';
import { EVENTOS, PujaAceptadaEvento, SubastaCerradaEvento } from '../infraestructura/eventos';

const sala = (subastaId: number) => `subasta:${subastaId}`;
const salaUsuario = (usuarioId: number) => `usuario:${usuarioId}`;

/**
 * GATEWAY WEBSOCKET (capa API y tiempo real, decisión D2).
 * - Autentica el JWT en el handshake (paso 2 del flujo de puja).
 * - Mantiene una sala por subasta y una sala privada por usuario.
 * - Recibe "pujar" y responde con acuse (ack) aceptada/rechazada (pasos 1 y 2b).
 * - Difunde "puja:aceptada" a toda la sala (paso 6). Con el adaptador Redis
 *   la difusión llega a clientes conectados a cualquier réplica.
 *
 * Mensajes cliente -> servidor: unirse, salir, pujar
 * Mensajes servidor -> cliente: puja:aceptada, subasta:cerrada, subasta:estado, notificacion
 */
@WebSocketGateway({ cors: { origin: '*' } })
export class SubastasGateway implements OnGatewayConnection {
  @WebSocketServer() server: Server;
  private readonly log = new Logger('Gateway');

  constructor(
    private readonly auth: AuthService,
    private readonly motor: MotorPujasService,
    private readonly subastas: SubastasService,
  ) {}

  handleConnection(cliente: Socket): void {
    const token = cliente.handshake.auth?.token ?? cliente.handshake.query?.token;
    const usuario = this.auth.verificar(Array.isArray(token) ? token[0] : token);
    if (!usuario) {
      cliente.emit('error_autenticacion', { mensaje: 'Token ausente o inválido' });
      cliente.disconnect(true);
      return;
    }
    cliente.data.usuario = usuario;
    cliente.join(salaUsuario(usuario.id));
  }

  /** Entrar a la sala de una subasta. Devuelve el estado vigente (también al reconectar). */
  @SubscribeMessage('unirse')
  async unirse(@ConnectedSocket() cliente: Socket, @MessageBody() datos: { subastaId: number }) {
    try {
      const id = Number(datos?.subastaId);
      const estado = await this.subastas.estadoVigente(id);
      await cliente.join(sala(id));
      return { ok: true, ...estado, instancia: process.env.INSTANCIA ?? 'local' };
    } catch (e) {
      return { ok: false, mensaje: e.message };
    }
  }

  @SubscribeMessage('salir')
  async salir(@ConnectedSocket() cliente: Socket, @MessageBody() datos: { subastaId: number }) {
    await cliente.leave(sala(Number(datos?.subastaId)));
    return { ok: true };
  }

  /** Paso 1 del flujo crítico: puja(subasta, monto) + JWT del handshake. */
  @SubscribeMessage('pujar')
  async pujar(@ConnectedSocket() cliente: Socket, @MessageBody() datos: { subastaId: number; monto: number }) {
    const usuario: UsuarioToken = cliente.data.usuario;
    if (usuario.rol !== 'POSTOR') {
      return { aceptada: false, motivo: 'SIN_PERMISO', mensaje: 'Solo los postores pueden pujar.' };
    }
    try {
      return await this.motor.pujar(Number(datos?.subastaId), usuario, datos?.monto);
    } catch (e) {
      this.log.warn(`Error al pujar: ${e.message}`);
      return { aceptada: false, motivo: 'ERROR', mensaje: e.message };
    }
  }

  // ---- Suscripciones a eventos de dominio (Publicación/Suscripción) ----

  @OnEvent(EVENTOS.PUJA_ACEPTADA)
  difundirPuja(e: PujaAceptadaEvento): void {
    this.server.to(sala(e.subastaId)).emit('puja:aceptada', { ...e, horaServidor: new Date().toISOString() });
  }

  @OnEvent(EVENTOS.SUBASTA_CERRADA)
  difundirCierre(e: SubastaCerradaEvento): void {
    this.server.to(sala(e.subastaId)).emit('subasta:cerrada', e);
  }

  @OnEvent(EVENTOS.SUBASTA_ACTIVADA)
  alActivar(e: { subastaId: number }): Promise<void> {
    return this.difundirEstado(e);
  }

  @OnEvent(EVENTOS.SUBASTA_CANCELADA)
  alCancelar(e: { subastaId: number }): Promise<void> {
    return this.difundirEstado(e);
  }

  private async difundirEstado(e: { subastaId: number }): Promise<void> {
    const estado = await this.subastas.estadoVigente(e.subastaId);
    this.server.to(sala(e.subastaId)).emit('subasta:estado', estado);
  }

  @OnEvent(EVENTOS.NOTIFICACION_CREADA)
  enviarNotificacion(e: { usuarioId: number; notificacion: unknown }): void {
    this.server.to(salaUsuario(e.usuarioId)).emit('notificacion', e.notificacion);
  }
}
