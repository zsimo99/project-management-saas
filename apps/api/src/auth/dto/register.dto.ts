import { IsEmail, IsString, MinLength } from "class-validator"
import { IsBcryptLength } from "./is-bcrypt-length.js"

export class RegisterDto {
    @IsString()
    @MinLength(6)
    name: string;

    @IsEmail()
    email: string

    @IsString()
    @MinLength(8)
    @IsBcryptLength()
    password: string
}