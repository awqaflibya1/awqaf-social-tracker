import { body, handle, ok } from '@/lib/http';
import { listTasks, taskAction } from '@/lib/tasks';
import { requireUser } from '@/lib/users';

// المهام. GET: كل المهام للمنسق وأمين المخزن، ومهام الموظف لغيرهما. POST {action}: create | update | archive_ok | close | cancel.
export const GET = (req: Request) => handle(req, async () => ok({ tasks: await listTasks(await requireUser(req)) }));
export const POST = (req: Request) => handle(req, async () => ok(await taskAction(await requireUser(req), await body(req))));
