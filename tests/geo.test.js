import test from "node:test";
import assert from "node:assert/strict";
import {
  reversePlaceName,
  shortPlaceName,
  formatFullAddress,
  formatSearchAddress,
} from "../src/geo.js";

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

test("v5: 역지오코딩 주소는 한국어 주소 순서(시·도 → 동·면)로 뒤집어 보여준다", () => {
  assert.equal(
    formatFullAddress({
      display_name:
        "표선해수욕장, 표선동서로, 표선리, 표선면, 서귀포시, 제주특별자치도, 대한민국",
    }),
    "제주특별자치도 서귀포시 표선면 표선리 표선동서로",
  );
  assert.equal(formatFullAddress({ display_name: "서울역광장, 봉래동2가, 중구, 서울특별시, 대한민국" }), "서울특별시 중구 봉래동2가 서울역광장");
  assert.equal(formatFullAddress({ name: "서울역광장" }), "");
  assert.equal(formatFullAddress(null), "");
  // 실제 Nominatim 응답의 우편번호 조각과 접미사는 주소에서 뺀다.
  assert.equal(
    formatFullAddress({
      display_name: "당포마을, 표선리, 표선면, 서귀포시, 제주특별자치도, 63629, 대한민국",
    }),
    "제주특별자치도 서귀포시 표선면 표선리 당포마을",
  );
});

test("v5: 동·면·마을 이름이 있을 때 도로명 대신 동네 이름을 고른다", () => {
  assert.equal(
    reversePlaceName({
      name: "",
      address: { road: "표선동서로", village: "표선리", town: "표선면" },
    }),
    "표선리",
  );
});

test("v5: 검색 결과 주소는 장소 이름을 빼고 한국어 순서로 정리한다", () => {
  assert.equal(
    formatSearchAddress(
      {
        display_name:
          "강남역, 강남대로, 서초구, 서울특별시, 대한민국",
      },
      "강남역",
    ),
    "서울특별시 서초구 강남대로",
  );
  assert.equal(
    formatSearchAddress({ display_name: "광화문, 종로구, 서울특별시" }, "광화문"),
    "서울특별시 종로구",
  );
  assert.equal(formatSearchAddress({}, "광화문"), "");
});
