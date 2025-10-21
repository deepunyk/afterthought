-- Update all default category colors to their proper values
UPDATE custom_categories SET color = '#ef4444' WHERE name = 'bug report';
UPDATE custom_categories SET color = '#8b5cf6' WHERE name = 'feature request';
UPDATE custom_categories SET color = '#f59e0b' WHERE name = 'support ticket';
UPDATE custom_categories SET color = '#3b82f6' WHERE name = 'code review';
UPDATE custom_categories SET color = '#10b981' WHERE name = 'meeting notes';
UPDATE custom_categories SET color = '#6366f1' WHERE name = 'documentation';
UPDATE custom_categories SET color = '#06b6d4' WHERE name = 'reference';
UPDATE custom_categories SET color = '#6b7280' WHERE name = 'other';
