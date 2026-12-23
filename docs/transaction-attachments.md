# HisabSetu — Transaction Attachments

- Supports `personal_expense` and `group_expense` attachments (`JPG`, `JPEG`, `PNG`, `WEBP`, `PDF`, max 10 MB).
- Group expense attachments verify active group membership (`assertGroupAccess`), record `GroupAuditLog` entries, and never alter group balances.
- Deleting an attachment removes the private file and unlinks `attachmentIds` without deleting the parent expense.
