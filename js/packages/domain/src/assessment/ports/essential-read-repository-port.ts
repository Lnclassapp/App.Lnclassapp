export interface EssentialReadRepositoryPort {
  /** Idempotent sur (student_id, essential_id) : la première ouverture pose first_read_at, chaque ouverture avance last_read_at. → true */
  record(input: { studentId: number; essentialId: number; at: Date }): Promise<boolean>
}
