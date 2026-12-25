import test from "node:test";
import assert from "node:assert/strict";
import { reversePlaceName, shortPlaceName } from "../src/geo.js";

test("reversePlaceName prefers a real place name", () => {
  assert.equal(
    reversePlaceName({
      name: "서울역광장",
      address: { square: "서울역광장", quarter: "봉래동2가" },
    }),
    "서울역광장",
  );
});

test("reversePlaceName falls back to the neighbourhood when only a road is named", () => {
  assert.equal(
    reversePlaceName({
      name: "광양11길",
      address: { road: "광양11길", quarter: "이도이동", city: "제주시" },
    }),
    "이도이동",
  );
});

test("reversePlaceName uses quarter/borough/city when the result has no name", () => {
  assert.equal(
    reversePlaceName({
      name: "",
      address: { quarter: "다율동", city: "파주시" },
    }),
    "다율동",
  );
  assert.equal(
    reversePlaceName({ name: "", address: { city: "파주시" } }),
    "파주시",
  );
  assert.equal(reversePlaceName(null), "");
});

test("shortPlaceName keeps search result names and falls back safely", () => {
  assert.equal(shortPlaceName({ name: "경복궁" }), "경복궁");
  assert.equal(shortPlaceName({ display_name: "서울역, 봉래동, 서울" }), "서울역");
  assert.equal(shortPlaceName({}, "기본"), "기본");
});
