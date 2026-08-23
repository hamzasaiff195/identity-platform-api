import { Controller } from '@nestjs/common';
import { AuthorizationService } from './authorization.service';

@Controller('autorization')
export class AuthorizationController {
  constructor(private readonly authorizationService: AuthorizationService) {}
}
