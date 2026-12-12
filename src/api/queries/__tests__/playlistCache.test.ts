import { expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import { keys } from "../../queryKeys";
import { editPlaylistLists, playlistPreview } from "../playlistCache";

const home = keys.playlists.list({ limit: 20 });
const library = keys.playlists.list({ scope: "all" });
const search = [...keys.playlists.list({ search: "again" }), "pages"];
const old = { id: 5, name: "Again", artwork_media_id: "723" };
const copy = { ...old, id: 7 };

test("delete by id in Home, Library and paged search, preserving a reimport with the same cover", () => {
  const client = new QueryClient();
  client.setQueryData(home, [old]);
  client.setQueryData(library, [old, copy]);
  const hits = { pages: [[copy], [old]], pageParams: [1, 2] };
  client.setQueryData(search, hits);
  const undo = editPlaylistLists(client, old.id);
  expect(client.getQueryData(home)).toEqual([]);
  expect(client.getQueryData(library)).toEqual([copy]);
  expect(client.getQueryData(search)).toEqual({ pages: [[copy], []], pageParams: [1, 2] });
  undo();
  expect(client.getQueryData(search)).toEqual(hits);
  expect(client.getQueryData(home)).toEqual([old]);
  client.clear();
});

test("a late rename rollback cannot overwrite a refresh or restore data after logout", () => {
  const client = new QueryClient();
  client.setQueryData(search, { pages: [[old, copy]], pageParams: [1] });
  client.setQueryData(library, [old, copy]);
  const undo = editPlaylistLists(client, old.id, { name: "Changed" });
  expect(client.getQueryData(search)).toEqual({ pages: [[{ ...old, name: "Changed" }, copy]], pageParams: [1] });
  client.setQueryData(library, [copy]);
  client.removeQueries({ queryKey: search });
  undo();
  expect(client.getQueryData(library)).toEqual([copy]);
  expect(client.getQueryData(search)).toBeUndefined();
  client.clear();
});

test("paint a preview from Home while Library is loading, ignoring search results", () => {
  const client = new QueryClient();
  client.setQueryData(search, { pages: [[copy]], pageParams: [1] });
  client.setQueryData(keys.playlists.list({ search: "legacy" }), [copy]);
  expect(playlistPreview(client)).toBeUndefined();
  client.setQueryData(home, [old]);
  expect(playlistPreview(client)).toEqual([old]);
  expect(client.getQueryData(library)).toBeUndefined();
  client.setQueryData(library, [copy, old]);
  expect(playlistPreview(client, 1)).toEqual([copy]);
  client.clear();
});
