import {
  Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, ValueTransformer,
} from 'typeorm';
import { EstadoSubasta, Rol } from '../dominio/reglas-subasta';

/** PostgreSQL devuelve NUMERIC como texto; se convierte a number al leer. */
const decimal: ValueTransformer = {
  to: (v: number | null) => v,
  from: (v: string | null) => (v === null ? null : Number(v)),
};

@Entity('usuarios')
export class Usuario {
  @PrimaryGeneratedColumn() id!: number;
  @Column({ length: 120 }) nombre!: string;
  @Index({ unique: true }) @Column({ length: 160 }) correo!: string;
  @Column({ name: 'hash_contrasena', length: 100, select: false }) hashContrasena!: string;
  @Column({ type: 'varchar', length: 20 }) rol!: Rol;
  @CreateDateColumn({ name: 'creado_en', type: 'timestamptz' }) creadoEn!: Date;
}

@Entity('subastas')
@Index('ix_subastas_estado_fin', ['estado', 'fechaFin'])
export class Subasta {
  @PrimaryGeneratedColumn() id!: number;
  @Column({ name: 'vendedor_id' }) vendedorId!: number;
  @ManyToOne(() => Usuario) @JoinColumn({ name: 'vendedor_id' }) vendedor?: Usuario;
  @Column({ length: 150 }) titulo!: string;
  @Column({ type: 'text' }) descripcion!: string;
  @Column({ name: 'imagen_url', type: 'varchar', length: 500, nullable: true }) imagenUrl!: string | null;
  @Column({ length: 60, default: 'General' }) categoria!: string;
  @Column({ name: 'precio_base', type: 'numeric', precision: 12, scale: 2, transformer: decimal }) precioBase!: number;
  @Column({ name: 'incremento_minimo', type: 'numeric', precision: 12, scale: 2, transformer: decimal }) incrementoMinimo!: number;
  @Column({ name: 'precio_actual', type: 'numeric', precision: 12, scale: 2, transformer: decimal }) precioActual!: number;
  @Column({ name: 'ganador_provisional_id', type: 'int', nullable: true }) ganadorProvisionalId!: number | null;
  @ManyToOne(() => Usuario) @JoinColumn({ name: 'ganador_provisional_id' }) ganadorProvisional?: Usuario | null;
  @Column({ name: 'total_pujas', type: 'int', default: 0 }) totalPujas!: number;
  @Column({ name: 'fecha_inicio', type: 'timestamptz' }) fechaInicio!: Date;
  @Column({ name: 'fecha_fin', type: 'timestamptz' }) fechaFin!: Date;
  @Column({ type: 'varchar', length: 20 }) estado!: EstadoSubasta;
  @Column({ type: 'int', default: 0 }) version!: number;
  @CreateDateColumn({ name: 'creado_en', type: 'timestamptz' }) creadoEn!: Date;
}

@Entity('pujas')
@Index('ix_pujas_subasta', ['subastaId', 'creadoEn'])
export class Puja {
  @PrimaryGeneratedColumn() id!: number;
  @Column({ name: 'subasta_id' }) subastaId!: number;
  @Column({ name: 'postor_id' }) postorId!: number;
  @ManyToOne(() => Usuario) @JoinColumn({ name: 'postor_id' }) postor?: Usuario;
  @Column({ type: 'numeric', precision: 12, scale: 2, transformer: decimal }) monto!: number;
  @Column({ type: 'varchar', length: 12 }) estado!: 'ACEPTADA' | 'RECHAZADA';
  @Column({ name: 'motivo_rechazo', type: 'varchar', length: 40, nullable: true }) motivoRechazo!: string | null;
  @CreateDateColumn({ name: 'creado_en', type: 'timestamptz' }) creadoEn!: Date;
}

@Entity('adjudicaciones')
export class Adjudicacion {
  @PrimaryGeneratedColumn() id!: number;
  @Index({ unique: true }) @Column({ name: 'subasta_id' }) subastaId!: number;
  @Column({ name: 'ganador_id' }) ganadorId!: number;
  @Column({ name: 'monto_final', type: 'numeric', precision: 12, scale: 2, transformer: decimal }) montoFinal!: number;
  @CreateDateColumn({ name: 'fecha', type: 'timestamptz' }) fecha!: Date;
}

@Entity('notificaciones')
@Index('ix_notificaciones_usuario', ['usuarioId', 'leida'])
export class Notificacion {
  @PrimaryGeneratedColumn() id!: number;
  @Column({ name: 'usuario_id' }) usuarioId!: number;
  @Column({ type: 'varchar', length: 30 }) tipo!: string;
  @Column({ type: 'varchar', length: 300 }) mensaje!: string;
  @Column({ name: 'subasta_id', type: 'int', nullable: true }) subastaId!: number | null;
  @Column({ default: false }) leida!: boolean;
  @CreateDateColumn({ name: 'creado_en', type: 'timestamptz' }) creadoEn!: Date;
}

export const ENTIDADES = [Usuario, Subasta, Puja, Adjudicacion, Notificacion];
