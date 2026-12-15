export class AppError extends Error {
  constructor(message, status = 400, fieldErrors = []) { super(message); this.status = status; this.fieldErrors = fieldErrors; }
}
export function ensure(condition, message, status = 400) { if (!condition) throw new AppError(message, status); }
