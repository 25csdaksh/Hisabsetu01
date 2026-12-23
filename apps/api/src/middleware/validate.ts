import type { NextFunction, Request, Response } from 'express';
import type { ZodType, ZodTypeDef } from 'zod';

export function validateBody<Output, Input = Output>(
  schema: ZodType<Output, ZodTypeDef, Input>
) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      next(parsed.error);
      return;
    }
    req.body = parsed.data;
    next();
  };
}

export function validateQuery<Output, Input = unknown>(
  schema: ZodType<Output, ZodTypeDef, Input>
) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      next(parsed.error);
      return;
    }
    (req as Request & { validatedQuery?: Output }).validatedQuery = parsed.data;
    next();
  };
}
