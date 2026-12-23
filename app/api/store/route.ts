import { AppError } from '@/lib/db';
import { body, handle, ok } from '@/lib/http';
import { requireUser } from '@/lib/users';
import { getVoucher, listSupplies, listVouchers, supplyHistory } from '@/lib/stock';
import { itemHistory, listItems, myDamages, myGear, seesStore, storeAction } from '@/lib/warehouse';

// المخزن. GET: كل المعدات ومكانها، وعهدتي. GET ?item=: سجل المعدة (للمخزن والمنسق).
// GET ?voucher=: ورقة للطباعة. GET ?supply=: حركة مادة.
// POST {action}: receive | issue | count | supply | paper، وitem | retire | book | unbook | checkout | received | return | repaired | comment.
export const GET = (req: Request) => handle(req, async () => {
  const u = await requireUser(req);
  const p = new URL(req.url).searchParams;
  const item = Number(p.get('item')) || 0, paper = Number(p.get('voucher')) || 0, supply = Number(p.get('supply')) || 0;
  if (paper) return ok(await getVoucher(u, paper));
  if (supply) return ok({ moves: await supplyHistory(u, supply) });
  if (item) {
    if (!seesStore(u)) throw new AppError('ليست لديك صلاحية لهذه العملية', 403);
    return ok(await itemHistory(item));
  }
  const [items, mine, damages, supplies, vouchers] = await Promise.all([listItems(), myGear(u), myDamages(u), listSupplies(), listVouchers(u)]);
  return ok({ items, mine, damages, supplies, vouchers });
});
export const POST = (req: Request) => handle(req, async () => ok(await storeAction(await requireUser(req), await body(req))));
