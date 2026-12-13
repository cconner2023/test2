import { createLogger } from './Logger';
import { getErrorMessage } from './errorUtils';

const logger = createLogger('ErrorHandler');

export function logError(context: string, error: unknown): void {
    logger.warn(`[${context}]`, getErrorMessage(error));
}
