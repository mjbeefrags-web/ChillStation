import { expect, test, vi } from "vitest";
import { hearAndroid } from "./android";

test("buttons on the phone run player commands", () => {
  const run = vi.fn(), seek = vi.fn();
  for (const c of ["play", "pause", "next", "prev"]) hearAndroid(c, run, seek);
  expect(run.mock.calls.flat()).toEqual(["play", "pause", "next", "prev"]);
  expect(seek).not.toHaveBeenCalled();
});
test("dragging the lock-screen timeline seeks", () => {
  const run = vi.fn(), seek = vi.fn();
  hearAndroid("seek:83.5", run, seek);
  expect(seek).toHaveBeenCalledWith(83.5);
  hearAndroid("seek:nonsense", run, seek);
  hearAndroid("seek:-4", run, seek);
  expect(seek).toHaveBeenCalledTimes(1);
});
test("anything else is ignored", () => {
  const run = vi.fn();
  hearAndroid("navigate:settings", run, vi.fn());
  hearAndroid("", run, vi.fn());
  expect(run).not.toHaveBeenCalled();
});
