// تحديثات قاعدة البيانات بالترتيب. لا تعدّل تحديثاً رُفع إلى main: أضف واحداً جديداً في آخر القائمة.
export const MIGRATIONS: string[] = [
  // 1: الموظفون، الجلسات، السجل، المهام، المخزن، الأضرار، التذكيرات
  `
  create table users(
    id int generated always as identity primary key,
    username text not null unique check (username ~ '^[a-z0-9._-]{3,30}$'),
    name text not null check (length(trim(name)) > 0),
    perms text[] not null default '{}',
    pass_hash text not null,
    must_change boolean not null default true,
    active boolean not null default true,
    telegram_id bigint,
    failed int not null default 0,
    locked_until timestamptz,
    created_at timestamptz not null default now()
  );
  create table sessions(
    token_hash text primary key,
    user_id int not null references users on delete cascade,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null
  );
  create index on sessions(user_id);

  -- سجل دائم: من فعل ماذا ومتى. لا يوجد في اللوحة ما يعدّله أو يحذفه.
  create table audit(
    id bigint generated always as identity primary key,
    at timestamptz not null default now(),
    user_id int references users,
    user_name text not null,
    action text not null,
    entity text not null,
    entity_id int,
    detail text
  );
  create index on audit(entity, entity_id);

  create table tasks(
    id int generated always as identity primary key,
    title text not null check (length(trim(title)) > 0),
    kind text not null check (kind in ('single','team')),
    place text not null default '',
    starts_on date not null,
    ends_on date not null,
    gear_due date not null,
    notes text not null default '',
    status text not null default 'open' check (status in ('open','closed','cancelled')),
    archive_ok_by int references users,
    archive_ok_at timestamptz,
    closed_at timestamptz,
    created_by int not null references users,
    created_at timestamptz not null default now(),
    check (ends_on >= starts_on), check (gear_due >= starts_on)
  );
  create table task_members(
    task_id int not null references tasks on delete cascade,
    user_id int not null references users,
    roles text[] not null default '{}',
    primary key(task_id, user_id)
  );
  create index on task_members(user_id);

  create table items(
    id int generated always as identity primary key,
    code text not null unique,
    name text not null check (length(trim(name)) > 0),
    category text not null default 'أخرى',
    serial text not null default '',
    notes text not null default '',
    state text not null default 'ok' check (state in ('ok','repair','lost','retired')),
    created_at timestamptz not null default now()
  );

  -- العهدة: صف لكل خروج. المعدة لا تخرج مرتين قبل أن ترجع (الفهرس الفريد بالأسفل).
  create table loans(
    id int generated always as identity primary key,
    item_id int not null references items,
    task_id int not null references tasks,
    holder_id int not null references users,
    due_on date not null,
    out_at timestamptz not null default now(),
    out_by int not null references users,
    out_note text not null default '',
    received_at timestamptz,
    in_at timestamptz,
    in_by int references users,
    in_condition text check (in_condition in ('ok','damaged','lost')),
    in_note text,
    -- لا إرجاع بدون حالة، ولا حالة غير سليمة بدون وصف.
    check ((in_at is null) = (in_condition is null)),
    check (in_at is null or in_by is not null),
    check (in_condition is null or in_condition = 'ok' or length(trim(coalesce(in_note,''))) >= 3)
  );
  create unique index loans_one_open on loans(item_id) where in_at is null;
  create index on loans(task_id);
  create index on loans(holder_id);

  -- حجز معدة لمهمة قادمة.
  create table bookings(
    item_id int not null references items,
    task_id int not null references tasks on delete cascade,
    primary key(item_id, task_id)
  );

  create table damages(
    id int generated always as identity primary key,
    item_id int not null references items,
    loan_id int not null unique references loans,
    task_id int not null references tasks,
    holder_id int not null references users,
    kind text not null check (kind in ('repair','broken','missing')),
    description text not null check (length(trim(description)) >= 3),
    recorded_at timestamptz not null default now(),
    recorded_by int not null references users,
    holder_comment text,
    resolved_at timestamptz,
    resolved_by int references users,
    resolved_note text
  );
  create index on damages(item_id);

  -- كل تذكير يُرسل مرة واحدة في اليوم لكل عهدة.
  create table reminders(
    loan_id int not null references loans on delete cascade,
    kind text not null,
    on_day date not null,
    sent_at timestamptz not null default now(),
    primary key(loan_id, kind, on_day)
  );
  `,
  // 2: قائمة ما قبل الخروج، وأيام عدم التوفر
  `
  -- بنود القائمة. لا يُعدّل نص بند استُعمل: يُوقف ويُضاف غيره، فيبقى تاريخ المهام صحيحاً.
  create table check_items(
    id int generated always as identity primary key,
    label text not null check (length(trim(label)) > 0),
    live boolean not null default false, -- يظهر فقط في مهمة فيها بث مباشر
    active boolean not null default true
  );
  create unique index check_items_label on check_items(label) where active;
  insert into check_items(label,live) values
    ('البطاريات مشحونة ومعها احتياطي',false),
    ('بطاقات الذاكرة فارغة ومعها احتياطي',false),
    ('الكاميرات والعدسات مجرّبة',false),
    ('الصوت مجرّب بتسجيل قصير',false),
    ('الشواحن والكوابل والحوامل موجودة',false),
    ('المكان والموعد مؤكدان',false),
    ('الإنترنت مجرّب ومعه بديل',true),
    ('المنصات مربوطة وملصق البث جاهز',true),
    ('صوت البث مسموع في OBS وغير مكتوم',true);
  create table task_checks(
    task_id int not null references tasks on delete cascade,
    item_id int not null references check_items,
    done_by int not null references users,
    done_at timestamptz not null default now(),
    primary key(task_id, item_id)
  );
  create table away(
    id int generated always as identity primary key,
    user_id int not null references users,
    from_on date not null,
    to_on date not null,
    created_by int not null references users,
    check (to_on >= from_on)
  );
  create index on away(user_id);
  create table task_reminders(
    task_id int not null references tasks on delete cascade,
    kind text not null,
    on_day date not null,
    primary key(task_id, kind, on_day)
  );
  `,
  // 3: المواد بالكمية (بطاريات، أشرطة...)، وأذونات المخزن المطبوعة
  `
  create table supplies(
    id int generated always as identity primary key,
    name text not null unique check (length(trim(name)) > 0),
    unit text not null default 'قطعة',
    min_qty int not null default 0 check (min_qty >= 0),
    qty int not null default 0 check (qty >= 0), -- لا يخرج أكثر من الموجود
    active boolean not null default true
  );
  -- ورقة رسمية مرقمة. تُحفظ محتوياتها كما كانت وقت إصدارها، فإعادة الطباعة تعطي نفس الورقة.
  create table vouchers(
    id int generated always as identity primary key,
    kind text not null check (kind in ('request','out','return','in','issue')),
    year int not null,
    seq int not null,
    task_id int references tasks,
    data jsonb not null,
    created_by int not null references users,
    created_at timestamptz not null default now(),
    unique(kind, year, seq)
  );
  create index on vouchers(task_id);
  create table supply_moves(
    id int generated always as identity primary key,
    supply_id int not null references supplies,
    delta int not null check (delta <> 0),
    left_qty int not null,
    kind text not null check (kind in ('in','out','count')),
    voucher_id int references vouchers,
    note text not null default '',
    by_id int not null references users,
    at timestamptz not null default now()
  );
  create index on supply_moves(supply_id);
  `,
];
