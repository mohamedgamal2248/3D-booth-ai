import { z } from "zod";
import { tr, type Lang } from "./i18n";

/** مراجعة العميل: تعليقات على العناصر + حالة الموافقة (بتتنقل جوه رابط المشاركة) */
export const ReviewCommentSchema = z.object({
  id: z.string().max(40),
  elementId: z.string().max(80).nullable(),
  elementLabel: z.string().max(120).default(""),
  text: z.string().min(1).max(1000),
  author: z.string().max(60).default(""),
  at: z.string().max(40),
  resolved: z.boolean().default(false),
});
export const ReviewSchema = z.object({
  status: z.enum(["draft", "changes", "approved"]).default("draft"),
  reviewer: z.string().max(60).default(""),
  comments: z.array(ReviewCommentSchema).max(200).default([]),
});
export type ReviewComment = z.infer<typeof ReviewCommentSchema>;
export type Review = z.infer<typeof ReviewSchema>;

export const EMPTY_REVIEW: Review = { status: "draft", reviewer: "", comments: [] };

export function safeReview(raw: unknown): Review {
  const r = ReviewSchema.safeParse(raw);
  return r.success ? r.data : EMPTY_REVIEW;
}

export const REVIEW_STATUS: Record<Review["status"], string> = { draft: "قيد المراجعة", changes: "مطلوب تعديلات", approved: "تمت الموافقة" };
const REVIEW_STATUS_EN: Record<Review["status"], string> = { draft: "In review", changes: "Changes requested", approved: "Approved" };
export const reviewStatus = (lang: Lang = "ar") => (lang === "en" ? REVIEW_STATUS_EN : REVIEW_STATUS);

/** تحويل التعليقات المفتوحة لتعليمات واضحة للـ AI */
export function commentsToNotes(comments: ReviewComment[], lang: Lang = "ar"): string {
  const open = comments.filter((c) => !c.resolved);
  if (!open.length) return "";
  return tr(lang, "تعديلات مطلوبة من مراجعة العميل:", "Changes requested in client review:") + "\n" + open.map((c, i) => `${i + 1}. ${c.elementLabel ? `[${c.elementLabel}] ` : ""}${c.text}`).join("\n");
}
