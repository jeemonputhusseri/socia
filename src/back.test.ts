import { describe, expect, it } from 'vitest';
import { makeBack } from './back';

/** A browser history and one phone: `press` is the Back button, `tick` lets the screen settle. */
function phone(start: unknown[] = [null]) {
  const entries = [...start];
  let at = entries.length - 1;
  let left = false;
  let todo: (() => void)[] = [];
  const hist = {
    get state() {
      return entries[at];
    },
    pushState(state: unknown) {
      entries.splice(at + 1, entries.length, state);
      at++;
    },
    go(n: number) {
      todo.push(() => move(n));
    },
  };
  const back = makeBack(hist, (run) => todo.push(run));
  const move = (n: number) => {
    if (at + n < 0) return void (left = true);
    at += n;
    back.moved(entries[at]);
  };
  const tick = () => {
    while (todo.length) {
      const now = todo;
      todo = [];
      now.forEach((f) => f());
    }
  };
  tick();
  return { back, tick, press: () => (move(-1), tick()), forward: () => (move(1), tick()), steps: () => at, gone: () => left };
}

/** Screens that open and close like React ones: closed by Back, or by their own button. */
function screens(p: ReturnType<typeof phone>) {
  const open: string[] = [];
  const show = (name: string) => {
    open.push(name);
    const off = p.back.add(() => open.splice(open.indexOf(name), 1));
    return () => {
      if (open.includes(name)) open.splice(open.indexOf(name), 1);
      off();
    };
  };
  return { open, show };
}

describe('the Back button', () => {
  it('closes one screen at a time, then leaves Socia', () => {
    const p = phone();
    const s = screens(p);
    s.show('Create');
    p.tick();
    s.show('Settings');
    p.tick();
    p.press();
    expect(s.open).toEqual(['Create']);
    p.press();
    expect(s.open).toEqual([]);
    expect(p.gone()).toBe(false);
    p.press();
    expect(p.gone()).toBe(true);
  });

  it('leaves no empty steps behind when a screen is closed with its own button', () => {
    const p = phone();
    const s = screens(p);
    const close = s.show('Sheet');
    p.tick();
    expect(p.steps()).toBe(1);
    close();
    p.tick();
    expect(p.steps()).toBe(0);
    p.press();
    expect(p.gone()).toBe(true);
  });

  it('counts a sheet that gives way to a post as one step', () => {
    const p = phone();
    const s = screens(p);
    const close = s.show('Sheet');
    p.tick();
    close();
    s.show('Post');
    p.tick();
    expect(p.steps()).toBe(1);
    p.press();
    expect(s.open).toEqual([]);
    expect(p.gone()).toBe(false);
  });

  it('clears the steps left from before a reload', () => {
    const p = phone([null, { socia: 1 }, { socia: 2 }]);
    expect(p.steps()).toBe(0);
    p.press();
    expect(p.gone()).toBe(true);
  });

  it('does not reopen anything on Forward', () => {
    const p = phone();
    const s = screens(p);
    s.show('Create');
    p.tick();
    p.press();
    p.forward();
    expect(s.open).toEqual([]);
    expect(p.steps()).toBe(0);
  });
});
