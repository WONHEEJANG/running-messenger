import { useEffect, useRef, useState } from "react";
import { SearchField } from "@toss/tds-mobile";
import { searchPlaces } from "./geo.js";
import Icon from "./icons.jsx";

// 지도 상단 검색바에서 여는 전체 화면 장소 검색.
// 입력하는 대로 Nominatim(한국어 우선) 결과를 보여주고, 고르면 지도로 돌아가 도착지로 설정한다.
export const QUICK_SEARCHES = ["표선해수욕장", "성산일출봉", "강남역", "운정중앙역"];

export default function SearchOverlay({ open, onClose, onPick }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [status, setStatus] = useState("");
  const [searching, setSearching] = useState(false);
  const timerRef = useRef(null);
  const ctrlRef = useRef(null);
  const seqRef = useRef(0);

  const abort = () => {
    clearTimeout(timerRef.current);
    timerRef.current = null;
    ctrlRef.current?.abort();
    ctrlRef.current = null;
  };

  useEffect(() => {
    if (!open) return undefined;
    setQuery("");
    setResults([]);
    setStatus("");
    setSearching(false);
    return () => {
      abort();
      seqRef.current += 1;
    };
  }, [open]);

  if (!open) return null;

  const runSearch = async (text) => {
    const q = text.trim();
    if (q.length < 2) return;
    const seq = ++seqRef.current;
    ctrlRef.current?.abort();
    const controller = new AbortController();
    ctrlRef.current = controller;
    setSearching(true);
    setStatus("장소를 찾고 있어요…");
    try {
      const found = await searchPlaces(q, { signal: controller.signal });
      if (seq !== seqRef.current) return;
      setResults(found);
      setSearching(false);
      setStatus(
        found.length
          ? `${found.length}곳을 찾았어요`
          : "검색 결과가 없어요. 다른 이름으로 찾아보세요.",
      );
    } catch (error) {
      if (error?.name === "AbortError") return;
      if (seq !== seqRef.current) return;
      setResults([]);
      setSearching(false);
      setStatus("장소 검색에 실패했어요. 잠시 후 다시 시도해주세요.");
    }
  };

  const onChange = (value) => {
    clearTimeout(timerRef.current);
    ctrlRef.current?.abort();
    const q = value.trim();
    setQuery(value);
    if (q.length < 2) {
      seqRef.current += 1;
      setResults([]);
      setSearching(false);
      setStatus(q ? "두 글자 이상 입력해주세요" : "");
      return;
    }
    setResults([]);
    setSearching(true);
    setStatus("장소를 찾고 있어요…");
    timerRef.current = setTimeout(() => runSearch(q), 350);
  };

  const chooseQuick = (text) => {
    clearTimeout(timerRef.current);
    ctrlRef.current?.abort();
    setQuery(text);
    runSearch(text);
  };

  return (
    <div
      id="search-overlay"
      className="search-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="장소 검색"
    >
      <div className="search-head">
        <button
          id="search-back"
          type="button"
          className="search-back"
          aria-label="검색 닫기"
          onClick={onClose}
        >
          <Icon name="back" size={22} strokeWidth={2.2} />
        </button>
        <div className="search-field-wrap">
          <SearchField
            placeholder="장소·주소를 검색해보세요 (예: 표선해수욕장)"
            aria-label="장소 검색"
            value={query}
            autoFocus
            onChange={(event) => onChange(event.target.value)}
          />
        </div>
      </div>

      <div className="search-body">
        <div className="search-quick" aria-label="추천 검색어">
          {QUICK_SEARCHES.map((text) => (
            <button
              key={text}
              type="button"
              className="search-chip"
              data-query={text}
              onClick={() => chooseQuick(text)}
            >
              <Icon name="search" size={13} />
              {text}
            </button>
          ))}
        </div>
        {status && (
          <div id="search-status" className="search-status" role="status">
            {searching && <span className="search-spinner" aria-hidden="true" />}
            {status}
          </div>
        )}
        <ul id="search-results" className="search-results">
          {results.map((place, index) => (
            <li key={`${place.name}-${place.c[0]}-${place.c[1]}-${index}`}>
              <button
                type="button"
                className="search-result"
                data-index={index}
                onClick={() => onPick(place)}
              >
                <span className="place-pin">
                  <Icon name="pin" size={18} />
                </span>
                <span className="place-copy">
                  <strong>{place.name}</strong>
                  {place.full && <small>{place.full}</small>}
                </span>
                <span className="search-result-go" aria-hidden="true">
                  <Icon name="chevron" size={16} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
