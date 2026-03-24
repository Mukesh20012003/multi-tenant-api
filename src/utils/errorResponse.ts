export interface ApiError {
  error: {
    code: string;
    message: string;
    details?: any;
  };
}

export function createErrorResponse(
  code: string,
  message: string,
  details?: any
): ApiError {
  return {
    error: {
      code,
      message,
      ...(details && { details }),
    },
  };
}