-- O literal de senha que existia nesta migration foi removido: o repositório
-- é público e qualquer senha versionada aqui fica recuperável por leitores.
--
-- A conta administrativa continua sendo criada, mas sem senha conhecida: o
-- hash é gerado aleatoriamente pelo próprio banco a cada aplicação. O
-- acesso legítimo passa por convite ou reset de senha, nunca por uma
-- credencial padrão implícita.
--
-- A rotação já aplicada ao ambiente está em
-- 20261104000001_rotate_default_admin_password.sql, que substitui o hash por
-- um valor aleatório irreversível.

UPDATE auth.users
SET email = 'admin@users.local',
    encrypted_password = extensions.crypt(encode(extensions.gen_random_bytes(32), 'hex'), extensions.gen_salt('bf')),
    email_confirmed_at = COALESCE(email_confirmed_at, now()),
    updated_at = now()
WHERE email = 'admin@admin.com';

UPDATE auth.identities
SET provider_id = user_id::text,
    identity_data = jsonb_set(identity_data, '{email}', '"admin@users.local"'),
    updated_at = now()
WHERE user_id = (SELECT id FROM auth.users WHERE email = 'admin@users.local');

UPDATE public.profiles
SET email = 'admin@users.local'
WHERE user_id = (SELECT id FROM auth.users WHERE email = 'admin@users.local');
