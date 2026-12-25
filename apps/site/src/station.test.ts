import { expect, test } from "vitest";
import { stationUrl } from "./station";

test("an address on the home network gets http, Festi's port and the app path", () => {
  expect(stationUrl("192.168.1.20")).toBe("http://192.168.1.20:8765/app/");
  expect(stationUrl("beast-pc.local")).toBe("http://beast-pc.local:8765/app/");
  expect(stationUrl("localhost")).toBe("http://localhost:8765/app/");
  expect(stationUrl("my-nas")).toBe("http://my-nas:8765/app/");
});
test("a real web address gets https and no port", () => {
  expect(stationUrl("music.example.com")).toBe("https://music.example.com/app/");
  expect(stationUrl("beast.tail1234.ts.net/")).toBe("https://beast.tail1234.ts.net/app/");
});
test("what someone typed or pasted in full is kept", () => {
  expect(stationUrl("http://192.168.1.20:9000")).toBe("http://192.168.1.20:9000/app/");
  expect(stationUrl(" https://music.example.com/app/library?x=1 ")).toBe("https://music.example.com/app/");
  expect(stationUrl("100.101.102.103:8765")).toBe("http://100.101.102.103:8765/app/");
});
test("a pairing link still pairs", () => {
  expect(stationUrl("http://192.168.1.20:8765/pair?code=ABC123")).toBe("http://192.168.1.20:8765/pair?code=ABC123");
});
test("nonsense and other kinds of link are refused", () => {
  for (const bad of ["", "   ", "not an address", "javascript:alert(1)", "ftp://x.com", "http://", "http://user:pw@example.com"]) expect(stationUrl(bad), bad).toBeNull();
});
