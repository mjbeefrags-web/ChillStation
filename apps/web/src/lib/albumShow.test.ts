import { describe, expect, it } from "vitest";
import { showAlbums } from "./lineup";
describe("albums that can be a show", () => {
  it("are the ones with enough songs, longest first", () => {
    const songs = [...Array(5).fill({ album_id: 1 }), ...Array(17).fill({ album_id: 2 }), { album_id: 3 }];
    expect(showAlbums([{ id: 1, title: "B" }, { id: 2, title: "A" }, { id: 3, title: "Single" }], songs).map((x) => [x.album.id, x.songs])).toEqual([[2, 17], [1, 5]]);
  });
});
