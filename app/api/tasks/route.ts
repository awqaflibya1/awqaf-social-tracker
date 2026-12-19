import { body, handle, ok } from '@/lib/http';
import { checkItems, listTasks, taskAction } from '@/lib/tasks';
import { requireUser } from '@/lib/users';

// المهام. GET: كل المهام للمنسق وأمين المخزن، ومهام الموظف لغيرهما. POST {action}: create | update | check | archive_ok | close | cancel،
// وبنود قائمة ما قبل الخروج: item_add | item_off.
export const GET = (req: Request) => handle(req, async () => {
  const [tasks, items] = await Promise.all([requireUser(req).then(listTasks), checkItems()]);
  return ok({ tasks, items });
});
export const POST = (req: Request) => handle(req, async () => ok(await taskAction(await requireUser(req), await body(req))));
