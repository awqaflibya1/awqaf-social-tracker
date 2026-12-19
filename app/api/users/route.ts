import { body, handle, ok } from '@/lib/http';
import { can, listUsers, requireUser, userAction } from '@/lib/users';

// الموظفون. GET: الأسماء لمن يوزع المهام، وكل التفاصيل للمدير. POST للمدير: create | update | reset.
export const GET = (req: Request) => handle(req, async () => {
  const u = await requireUser(req);
  return ok({ users: can(u, 'tasks', 'store') ? await listUsers(can(u)) : [] });
});
export const POST = (req: Request) => handle(req, async () => ok(await userAction(await requireUser(req), await body(req))));
