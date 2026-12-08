/** TEMPORARY: measures how long Netlify lets a function run. Waits, returns nothing else. Removed right after the test. */
export default async (req: Request): Promise<Response> => {
  const s = Math.min(58, Math.max(1, Number(new URL(req.url).searchParams.get('s')) || 1));
  await new Promise((r) => setTimeout(r, s * 1000));
  return new Response(JSON.stringify({ waited: s }), { headers: { 'content-type': 'application/json' } });
};

export const config = { path: '/api/wait-probe' };
