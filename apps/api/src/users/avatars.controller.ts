import { Controller, Get, Param, ParseUUIDPipe, Res } from '@nestjs/common';
import type { Response } from 'express';
import { AvatarsService } from './avatars.service.js';

@Controller('users')
export class AvatarsController {
  constructor(private readonly avatarsService: AvatarsService) {}

  /**
   * GET /users/:id/avatar/:version
   * No sign-in needed: <img> tags cannot refresh an expired token, and the link contains
   * an unguessable id. A new photo gets a new link, so browsers can cache it for good.
   */
  @Get(':id/avatar/:version')
  async read(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('version', ParseUUIDPipe) version: string,
    @Res() res: Response,
  ) {
    const data = await this.avatarsService.read(id, version);
    res
      .set({
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'private, max-age=31536000, immutable',
        // The file is user supplied: never let a browser treat it as anything else
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      })
      .send(data);
  }
}
