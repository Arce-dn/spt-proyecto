import { IsEmail, IsIn, IsString, Length, MinLength } from 'class-validator';

export class RegistroDto {
  @IsString() @Length(2, 80)
  nombre: string;

  @IsEmail()
  email: string;

  @IsString() @MinLength(6)
  password: string;

  @IsIn(['POSTOR', 'VENDEDOR'])
  rol: 'POSTOR' | 'VENDEDOR';
}

export class LoginDto {
  @IsEmail()
  email: string;

  @IsString()
  password: string;
}
