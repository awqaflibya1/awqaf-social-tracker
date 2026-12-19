import { body, handle, ok } from '@/lib/http';
import { team, teamAction } from '@/lib/team';
import { requireUser } from '@/lib/users';

// جاهزية الفريق (للمنسق والمدير). GET ?from=&to=: المتوفر والمشغول. POST {action}: away | back.
export const GET = (req: Request) => handle(req, async () => {
  const p = new URL(req.url).searchParams;
  return ok(await team(await requireUser(req), p.get('from'), p.get('to')));
});
export const POST = (req: Request) => handle(req, async () => ok(await teamAction(await requireUser(req), await body(req))));
