export class TaskProblem extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) { super(message); }
}
