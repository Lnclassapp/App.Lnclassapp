import type { ImportReportModel } from "#contracts/teams/imports.ts"

export const report = (fields: Partial<ImportReportModel> = {}): ImportReportModel => ({
  publicId: "rapport1",
  kind: "schools",
  filename: "ecoles.json",
  fileCount: 1,
  status: "completed",
  importedCount: 3,
  skippedCount: 1,
  errorCount: 0,
  importedByName: "Équipe Contenu",
  createdAt: "2026-12-26T10:00:00Z",
  finishedAt: null,
  totalCount: 4,
  processedCount: 4,
  isStalled: false,
  details: {},
  importErrors: [],
  files: [],
  ...fields,
})
