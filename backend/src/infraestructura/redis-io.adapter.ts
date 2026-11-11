import { IoAdapter } from '@nestjs/platform-socket.io';
import { ServerOptions } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { createClient } from 'redis';
import { Logger } from '@nestjs/common';

/**
 * Adaptador Socket.IO + Redis Pub/Sub (decisión D4).
 * Permite que un evento emitido en app-1 llegue a los clientes conectados en app-2.
 * La entrega es "a lo sumo una vez": el cliente resincroniza su estado al reconectar.
 */
export class RedisIoAdapter extends IoAdapter {
  private adapterConstructor: ReturnType<typeof createAdapter>;
  private readonly log = new Logger('RedisIoAdapter');

  async conectar(url: string): Promise<void> {
    const pub = createClient({ url });
    const sub = pub.duplicate();
    pub.on('error', (e) => this.log.error(`Redis: ${e.message}`));
    sub.on('error', (e) => this.log.error(`Redis: ${e.message}`));
    await Promise.all([pub.connect(), sub.connect()]);
    this.adapterConstructor = createAdapter(pub, sub);
    this.log.log(`Difusión entre instancias habilitada (${url})`);
  }

  createIOServer(port: number, options?: ServerOptions): any {
    const server = super.createIOServer(port, options);
    server.adapter(this.adapterConstructor);
    return server;
  }
}
