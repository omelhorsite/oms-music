import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { DDL, MIGRATION_OFFLINE_COLLECTION_SONGS } from "@/db/schema";
import { addCollection, collectionMemberships, listCollectionSongKeys, replaceCollectionSongs, unsharedCollectionSongs } from "../db";

test("SQLite keeps unopened shared songs and rolls back a failed membership update", () => {
  const sqlite = new Database(":memory:");
  try {
    sqlite.exec(DDL + MIGRATION_OFFLINE_COLLECTION_SONGS);
    const db = {
      getAllSync: (sql, params) => sqlite.query(sql).all(...(params ?? [])),
      runSync: (sql, params) => sqlite.query(sql).run(...params),
      withTransactionSync: (fn) => sqlite.transaction(fn)(),
    };
    addCollection(db, "A");
    addCollection(db, "B");
    const keys = Array.from({ length: 1000 }, (_, i) => String(i + 1));
    replaceCollectionSongs(db, "A", keys);
    replaceCollectionSongs(db, "B", ["1", "101", "1000"]);
    expect(collectionMemberships(db).get("A")).toHaveLength(1000);
    expect(collectionMemberships(db).get("B")).toHaveLength(3);
    const removable = unsharedCollectionSongs(db, "A");
    expect(removable).toHaveLength(997);
    expect(removable).not.toContain("101");
    sqlite.exec("CREATE TRIGGER broken BEFORE INSERT ON offline_collection_songs WHEN new.position = 301 BEGIN SELECT RAISE(ABORT, 'write failed'); END;");
    expect(() => replaceCollectionSongs(db, "A", keys.slice(100))).toThrow("write failed");
    expect(listCollectionSongKeys(db, "A")).toEqual(keys);
  } finally {
    sqlite.close();
  }
});
