import { Request, Response, NextFunction } from 'express';
import { runInTurn } from './actionQueue';

type AsyncRequestHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

const CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Passes errors on. Requests of a signed-in account that change something run one after another. */
export const asyncHandler = (fn: AsyncRequestHandler) =>
  (req: Request, res: Response, next: NextFunction) => {
    const handle = () => fn(req, res, next);
    const accountId = CHANGING_METHODS.has(req.method) ? req.player?.accountId : undefined;
    return (accountId ? runInTurn(accountId, handle) : handle()).catch(next);
  };
