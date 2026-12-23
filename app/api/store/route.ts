import { AppError } from '@/lib/db';
import { body, handle, ok } from '@/lib/http';
import { requireUser } from '@/lib/users';
import { itemHistory, listItems, myDamages, myGear, seesStore, storeAction } from '@/lib/warehouse';

// المخزن. GET: كل المعدات ومكانها، وعهدتي. GET ?item=: سجل المعدة (للمخزن والمنسق).
// POST {action}: item | retire | book | unbook | checkout | received | return | repaired | comment.
export const GET = (req: Request) => handle(req, async () => {
  const u = await requireUser(req);
  const item = Number(new URL(req.url).searchParams.get('item')) || 0;
  if (item) {
    if (!seesStore(u)) throw new AppError('ليست لديك صلاحية لهذه العملية', 403);
    return ok(await itemHistory(item));
  }
  const [items, mine, damages] = await Promise.all([listItems(), myGear(u), myDamages(u)]);
  return ok({ items, mine, damages });
});
export const POST = (req: Request) => handle(req, async () => ok(await storeAction(await requireUser(req), await body(req))));
