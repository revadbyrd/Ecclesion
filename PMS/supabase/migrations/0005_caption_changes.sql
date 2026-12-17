-- PMS 0005: shorter captions (the words shown on screen).
--
-- Run this in Supabase: SQL Editor -> New query -> paste -> Run. Safe to run twice.
-- Only captions change; the codes (1, PND, 4HD) and every saved item stay the same.
update codes set caption = 'Superior/Money Maker'
 where code_type = 'PMS.PriorityImportance' and code = '1';
update codes set caption = 'Pending'
 where (code_type = 'PMS.ProjectStatus' and code = 'PND')
    or (code_type = 'PMS.TaskStatus' and code = '4HD');
