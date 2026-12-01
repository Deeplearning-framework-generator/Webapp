INSERT INTO block_version (block_id, version, code, params, inputs, outputs, required_methods, create_date, create_by)
SELECT b.id, 1, NULL, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, v.required_methods::jsonb, now(), 'seed'
FROM (VALUES
    ('Module',  'torch.nn',         '["forward"]'),
    ('Dataset', 'torch.utils.data', '["__len__", "__getitem__"]')
) AS v(name, registry_name, required_methods)
JOIN block b ON b.name = v.name AND b.registry_name = v.registry_name AND b.delete_date IS NULL
WHERE NOT EXISTS (
    SELECT 1 FROM block_version bv WHERE bv.block_id = b.id AND bv.version = 1
);

INSERT INTO block_version (block_id, version, code, params, inputs, outputs, create_date, create_by)
SELECT b.id, 1, NULL, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, now(), 'seed'
FROM (VALUES
    ('Module',  'torch.nn'),
    ('Dataset', 'torch.utils.data')
) AS v(name, registry_name)
JOIN block b ON b.name = v.name AND b.registry_name = v.registry_name AND b.delete_date IS NULL
WHERE NOT EXISTS (
    SELECT 1 FROM block_version bv WHERE bv.block_id = b.id AND bv.version = 1
);