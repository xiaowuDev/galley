-- Match the old public description exactly against this blog's approved
-- profile revision. Read the former employer and role from that revision so
-- the retired personal details are not copied into the public source tree.
WITH legacy_profile AS (
  SELECT substr(r.body, instr(r.body, '### ') + length('### ')) AS first_job
  FROM document_revisions AS r
  JOIN documents AS d ON d.id = r.document_id
  WHERE d.kind = 'page' AND d.slug = 'about'
    AND r.rev_no = 7 AND r.state = 'approved'
    AND instr(r.body, '](https://github.com/xiaowuDev)') > 0
),
legacy_description AS (
  SELECT '我在' || replace(substr(first_job, 1, instr(first_job, char(10)) - 1), ' · ', '担任')
    || '，搭建 OTA 平台、小程序和供应商 App。' AS value
  FROM legacy_profile
)
UPDATE settings
SET value = '全栈开发 · 架构师'
WHERE key = 'description' AND value = (SELECT value FROM legacy_description);
