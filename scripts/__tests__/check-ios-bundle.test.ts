import { expect, test } from "bun:test";
import { checkIosBundle } from "../check-ios-bundle";

test("rejeita a escrita que sobrou no iOS depois de o Metro remover a declaração", () => {
  expect(() => checkIosBundle(`__d(function() {
    "use strict";
    const set = handler => { androidTrackHandler = handler };
    set(() => {});
  });`)).toThrow("androidTrackHandler");
});

test("aceita variáveis locais e acessos explícitos ao ambiente nativo", () => {
  checkIosBundle(`__d(function() {
    "use strict";
    let callback;
    const set = handler => { callback = handler };
    set(globalThis.onCommand);
    window.listener = callback;
  });`);
});

test("não aprova JavaScript que não consegue analisar", () => {
  expect(() => checkIosBundle("function (")).toThrow();
});
