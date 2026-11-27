-- The deployed profile can have a different revision number from the local copy.
-- Identify the owner's public profile and the retired employer-description format.
UPDATE settings
SET value = '全栈开发 · 架构师'
WHERE key = 'description'
  AND value GLOB '我在*担任*，搭建 OTA 平台、小程序和供应商 App。'
  AND EXISTS (
    SELECT 1 FROM documents AS d
    JOIN document_revisions AS r ON r.id = d.current_revision_id
    WHERE d.slug = 'about' AND d.kind = 'page' AND d.status = 'published'
      AND instr(r.body, 'https://github.com/xiaowuDev') > 0
  );
