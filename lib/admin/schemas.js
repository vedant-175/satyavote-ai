import { z } from "zod";

export const adminUsersQuerySchema = z.object({
  search: z.string().trim().max(120).optional().default(""),
  role: z.enum(["ALL", "SUBMITTER", "REVIEWER", "ADMIN"]).optional().default("ALL"),
  status: z.enum(["ALL", "ACTIVE", "SUSPENDED"]).optional().default("ALL"),
  dateFrom: z.string().trim().max(32).optional().default(""),
  dateTo: z.string().trim().max(32).optional().default(""),
  sort: z.enum(["createdAt", "updatedAt", "name", "email", "role"]).optional().default("createdAt"),
  order: z.enum(["asc", "desc"]).optional().default("desc"),
  page: z.coerce.number().int().min(1).max(1000).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

export const adminRoleUpdateSchema = z.object({
  role: z.enum(["SUBMITTER", "REVIEWER", "ADMIN"]),
  reason: z
    .string()
    .trim()
    .min(3, "A reason (at least 3 characters) is required for role changes.")
    .max(300, "Reason cannot exceed 300 characters."),
});

export const adminStatusUpdateSchema = z.object({
  status: z.enum(["ACTIVE", "SUSPENDED"]),
  reason: z
    .string()
    .trim()
    .min(3, "A reason (at least 3 characters) is required for account status changes.")
    .max(300, "Reason cannot exceed 300 characters."),
});

export const adminUserUpdateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Display name must be at least 2 characters.")
      .max(80, "Display name cannot exceed 80 characters.")
      .optional(),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email("Please enter a valid email address.")
      .max(120, "Email address cannot exceed 120 characters.")
      .optional(),
    role: z.enum(["SUBMITTER", "REVIEWER", "ADMIN"]).optional(),
    status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
    reason: z
      .string()
      .trim()
      .max(300, "Reason cannot exceed 300 characters.")
      .optional()
      .default(""),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.email !== undefined ||
      data.role !== undefined ||
      data.status !== undefined,
    { message: "At least one field must be provided to update." }
  );

export const adminSubmissionsQuerySchema = z.object({
  search: z.string().trim().max(120).optional().default(""),
  status: z
    .enum([
      "ALL",
      "RECEIVED",
      "PROCESSING",
      "AI_SUGGESTED",
      "IN_REVIEW",
      "ESCALATED",
      "PUBLISHED",
      "REJECTED",
      "FAILED",
    ])
    .optional()
    .default("ALL"),
  type: z.enum(["ALL", "TEXT", "LINK", "IMAGE"]).optional().default("ALL"),
  topic: z.string().trim().max(100).optional().default("ALL"),
  page: z.coerce.number().int().min(1).max(1000).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

export const adminReviewersQuerySchema = z.object({
  search: z.string().trim().max(120).optional().default(""),
  status: z.enum(["ALL", "ACTIVE", "SUSPENDED"]).optional().default("ALL"),
  page: z.coerce.number().int().min(1).max(1000).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

export const adminAuditLogsQuerySchema = z.object({
  search: z.string().trim().max(120).optional().default(""),
  event: z.string().trim().max(80).optional().default("ALL"),
  entity: z.string().trim().max(60).optional().default("ALL"),
  actorType: z.enum(["ALL", "USER", "SYSTEM"]).optional().default("ALL"),
  actorId: z.string().trim().max(80).optional().default(""),
  dateFrom: z.string().trim().max(32).optional().default(""),
  dateTo: z.string().trim().max(32).optional().default(""),
  page: z.coerce.number().int().min(1).max(1000).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(25),
});

export const adminMonitoringJobsQuerySchema = z.object({
  status: z
    .enum(["ALL", "PENDING", "RUNNING", "COMPLETED", "FAILED", "DEAD_LETTER"])
    .optional()
    .default("ALL"),
  submissionId: z.string().trim().max(80).optional().default(""),
  page: z.coerce.number().int().min(1).max(1000).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});
