import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service.js';
import { LoginBody } from './auth.schemas.js';
import { sessionClearCookie, sessionSetCookie } from './session.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** Signs in and sets the session cookie. The browser sends it back with every later request. */
  @Post('login')
  @HttpCode(200)
  async login(
    @Body({ schema: LoginBody }) body: LoginBody,
    @Res({ passthrough: true }) res: Response,
  ) {
    const user = await this.auth.login(body.email, body.password);
    if (!user) throw new UnauthorizedException('Email or password is wrong.');
    res.setHeader('Set-Cookie', sessionSetCookie(this.auth.tokenFor(user)));
    return { user };
  }

  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response) {
    res.setHeader('Set-Cookie', sessionClearCookie());
  }

  /** Who the browser is signed in as, or 401. */
  @Get('me')
  me(@Req() req: Request) {
    const session = this.auth.sessionFrom(req.headers.cookie);
    if (!session) throw new UnauthorizedException();
    const { userId, email, name, role } = session;
    return { user: { userId, email, name, role } };
  }
}
