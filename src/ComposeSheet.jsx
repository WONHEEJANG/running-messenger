import { useEffect, useRef, useState } from "react";
import {
  BottomSheet,
  Button,
  SearchField,
  SegmentedControl,
  TextArea,
  TextField,
} from "@toss/tds-mobile";
import {
  LIMITS,
  TIME_MODES,
  PayloadError,
  normalizePayload,
  makeShareLink,
  durationForMode,
  formatDuration,
  DEFAULT_SEAL_ID,
  SEALS,
} from "./payload.js";
import { searchPlaces, reversePlace, fetchRoute } from "./geo.js";
import { locate, locateFailureMessage } from "./location.js";
import { isTossEnv, createTossShareLink, sendTossShare } from "./toss.js";
import { haversineMeters } from "./journey.js";
import { PRESET_LIST } from "./places.js";
import { LETTER_TEMPLATES } from "./templates.js";
import { composeEtaText } from "./eta.js";
import { shareHeadline, shareMetaText, shareMessage } from "./share.js";
import { CHARACTER_LIST, avatarSvg, createCharacterPreview } from "./characters.js";
import Icon from "./icons.jsx";

const PUBLIC_WEB_ORIGIN = "https://chatting-6339f.web.app";

export const TIME_SHORT = {
  preview: "미리보기",
  rt5: "5분",
  rt15: "15분",
  rt30: "30분",
  run: "달리기",
};

function timeDetail(mode) {
  if (mode === "run") return "8km/h · 실제 달리기 속도로 달려요";
  return TIME_MODES.find((item) => item.id === mode)?.detail || "";
}

function modeSummary(timeMode, duration) {
  if (timeMode === "preview") return `미리보기 · ${Math.round(duration)}초`;
  return `실시간 도착 · ${Math.floor(duration / 60)}분`;
}

function publicWebUrl(encoded) {
  return `${PUBLIC_WEB_ORIGIN}/#m=${encoded}`;
}

export default function ComposeSheet({
  open,
  compose,
  updateCompose,
  onClose,
  onPickMap,
  onSent,
  onView,
  onAgain,
  notify,
}) {
  const previewRef = useRef(null);
  const [canvasEl, setCanvasEl] = useState(null);
  const searchTimerRef = useRef(null);
  const searchCtrlRef = useRef(null);
  const searchSeqRef = useRef(0);
  const [copied, setCopied] = useState(false);
  const [messageCopied, setMessageCopied] = useState(false);

  const editing = compose?.step === "edit";
  const composeDistance =
    compose?.origin && compose?.dest
      ? haversineMeters(compose.origin.c, compose.dest.c) * 1.28
      : 0;
  const characterId = compose?.character;
  const activeEndpoint = compose?.activeEndpoint;
  const step = compose?.step;

  const abortSearch = () => {
    clearTimeout(searchTimerRef.current);
    searchTimerRef.current = null;
    if (searchCtrlRef.current) {
      searchCtrlRef.current.abort();
      searchCtrlRef.current = null;
    }
  };

  // 시트가 닫히면 검색·미리보기 정리
  useEffect(() => {
    if (open) return undefined;
    abortSearch();
    return undefined;
  }, [open]);

  // 검증 오류가 나면 오류 문구를 화면 안으로 끌어온다.
  useEffect(() => {
    if (!open || !compose?.error) return;
    const el = document.getElementById("compose-error");
    el?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [open, compose?.error]);

  // 편지 쓰기 ↔ 공유 단계가 바뀌면 시트 스크롤을 맨 위로 되돌린다.
  useEffect(() => {
    if (!open) return;
    let node = document.getElementById(
      compose?.step === "link" ? "compose-link" : "compose-title",
    );
    while (node) {
      const cs = getComputedStyle(node);
      if (
        (cs.overflowY === "auto" || cs.overflowY === "scroll") &&
        node.scrollHeight > node.clientHeight
      ) {
        node.scrollTop = 0;
        break;
      }
      node = node.parentElement;
    }
  }, [open, compose?.step, compose?.link?.encoded]);

  // 장소 검색 결과가 나오면 목록이 바로 보이게 스크롤한다.
  useEffect(() => {
    if (!open || !compose?.results?.length) return;
    document
      .getElementById("c-results")
      ?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [open, compose?.results?.length]);

  useEffect(
    () => () => {
      abortSearch();
      previewRef.current?.dispose?.();
      previewRef.current = null;
    },
    [],
  );

  // 전령 3D 미리보기 (캔버스가 시트 안에 마운트되면 만든다)
  useEffect(() => {
    if (!open || step !== "edit" || !canvasEl) return undefined;
    let preview = previewRef.current;
    if (!preview || preview.canvas !== canvasEl) {
      preview?.dispose?.();
      preview = createCharacterPreviewSafe(canvasEl);
      if (preview) preview.canvas = canvasEl;
      previewRef.current = preview;
    }
    if (preview?.available && characterId) {
      preview.setCharacter(characterId);
      preview.start();
    }
    return () => {
      preview?.stop?.();
    };
  }, [open, step, canvasEl, characterId]);

  if (!compose) return null;

  const openPlacePanel = (kind) => {
    if (compose.activeEndpoint === kind) {
      closePlacePanel();
      return;
    }
    updateCompose({
      activeEndpoint: kind,
      search: "",
      results: [],
      searchStatus: "",
      error: "",
    });
  };

  const closePlacePanel = () => {
    abortSearch();
    updateCompose({
      activeEndpoint: null,
      search: "",
      results: [],
      searchStatus: "",
    });
  };

  const runSearch = async (query) => {
    const seq = ++searchSeqRef.current;
    searchCtrlRef.current?.abort();
    const controller = new AbortController();
    searchCtrlRef.current = controller;
    try {
      const results = await searchPlaces(query, { signal: controller.signal });
      if (seq !== searchSeqRef.current) return;
      updateCompose({
        results,
        searchStatus: results.length
          ? `${results.length}곳을 찾았어요`
          : "검색 결과가 없어요. 다른 이름으로 찾아보세요.",
      });
    } catch (error) {
      if (error?.name === "AbortError") return;
      if (seq !== searchSeqRef.current) return;
      updateCompose({
        results: [],
        searchStatus: "장소 검색에 실패했어요. 잠시 후 다시 시도해주세요.",
      });
    }
  };

  const onSearchChange = (value) => {
    clearTimeout(searchTimerRef.current);
    searchCtrlRef.current?.abort();
    const query = value.trim();
    if (query.length < 2) {
      updateCompose({
        search: value,
        results: [],
        searchStatus: query ? "두 글자 이상 입력해주세요" : "",
      });
      return;
    }
    updateCompose({
      search: value,
      results: [],
      searchStatus: "장소를 찾고 있어요…",
    });
    searchTimerRef.current = setTimeout(() => runSearch(query), 380);
  };

  const choosePlace = (place) => {
    const kind = compose.activeEndpoint || "origin";
    abortSearch();
    updateCompose({
      [kind]: { n: place.name || place.n, c: [place.c[0], place.c[1]] },
      activeEndpoint: null,
      search: "",
      results: [],
      searchStatus: "",
      error: "",
    });
  };

  const useMyLocation = async () => {
    updateCompose({ searchStatus: "내 위치를 찾고 있어요…" });
    const result = await locate();
    if (!result.ok) {
      updateCompose({ searchStatus: locateFailureMessage(result) });
      return;
    }
    const place = await reversePlace(result.coord);
    choosePlace({ name: place.n, c: result.coord, full: "현재 위치" });
  };

  const applyPreset = (preset) => {
    abortSearch();
    updateCompose({
      origin: { n: preset.origin.n, c: [...preset.origin.c] },
      dest: { n: preset.dest.n, c: [...preset.dest.c] },
      activeEndpoint: null,
      search: "",
      results: [],
      searchStatus: "",
      error: "",
    });
  };

  const validate = () => {
    const sender = compose.sender.trim();
    const recipient = compose.recipient.trim();
    const title = compose.title.trim();
    const body = compose.body.trim();
    if (!compose.origin || !compose.dest)
      return "출발지와 도착지를 모두 정해주세요.";
    if (haversineMeters(compose.origin.c, compose.dest.c) < 20)
      return "출발지와 도착지가 너무 가까워요. 20m 넘게 떨어진 곳으로 골라주세요.";
    if (!sender) return "보내는 사람 이름을 적어주세요.";
    if (!recipient) return "받는 사람 이름을 적어주세요.";
    if (sender.length > LIMITS.name || recipient.length > LIMITS.name)
      return `이름은 ${LIMITS.name}자까지 적을 수 있어요.`;
    if (!title) return "편지 제목을 적어주세요.";
    if (title.length > LIMITS.title)
      return `제목은 ${LIMITS.title}자까지 적을 수 있어요.`;
    if (!body)
      return "편지 본문이 비어 있어요. 한 줄이라도 마음을 적어주세요.";
    if (body.length > LIMITS.body)
      return `본문은 ${LIMITS.body}자까지 적을 수 있어요.`;
    return "";
  };

  const generate = async () => {
    if (compose.busy) return;
    const error = validate();
    if (error) {
      updateCompose({ error });
      return;
    }
    updateCompose({ busy: true, error: "" });
    try {
      const mode = compose.timeMode;
      let duration;
      if (mode === "run") {
        let distance = haversineMeters(compose.origin.c, compose.dest.c) * 1.28;
        try {
          const result = await fetchRoute(compose.origin.c, compose.dest.c);
          distance = result.route.distance;
        } catch {
          // 거리 예측값으로 계속 진행한다.
        }
        duration = Math.min(86400, durationForMode("run", distance));
      } else {
        duration = durationForMode(mode);
      }
      const payload = normalizePayload({
        v: 3,
        s: compose.sender.trim(),
        r: compose.recipient.trim(),
        o: { n: compose.origin.n, c: compose.origin.c },
        d: { n: compose.dest.n, c: compose.dest.c },
        t: compose.title.trim(),
        b: compose.body.trim(),
        ch: compose.character,
        seal: compose.seal || DEFAULT_SEAL_ID,
        md: mode === "preview" ? "preview" : "realtime",
        st: Date.now(),
        du: duration,
      });
      const { encoded, url: webUrl } = await makeShareLink(payload, window.location);
      let shareUrl = webUrl;
      let toss = false;
      if (isTossEnv()) {
        const tossLink = await createTossShareLink(encoded);
        if (tossLink) {
          shareUrl = tossLink;
          toss = true;
        } else {
          shareUrl = publicWebUrl(encoded);
        }
      }
      updateCompose({
        busy: false,
        step: "link",
        link: { url: shareUrl, webUrl, encoded, payload, toss },
        error: "",
      });
      onSent?.(payload, encoded);
    } catch (err) {
      updateCompose({
        busy: false,
        error:
          err instanceof PayloadError
            ? err.message
            : "링크를 만들지 못했어요. 잠시 후 다시 시도해주세요.",
      });
    }
  };

  const copyText = async (text) => {
    if (!text) return false;
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        area.setSelectionRange(0, text.length);
        const ok = document.execCommand("copy");
        area.remove();
        return ok;
      } catch {
        return false;
      }
    }
  };

  const copyLink = async () => {
    const url = compose.link?.url;
    if (!url) return false;
    const ok = await copyText(url);
    if (ok) {
      notify("링크를 복사했어요");
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } else {
      notify("링크를 길게 눌러 직접 복사해주세요");
    }
    return ok;
  };

  const copyShareMessage = async () => {
    const link = compose.link;
    if (!link) return false;
    const ok = await copyText(shareMessage(link.payload, link.url));
    if (ok) {
      notify("메시지와 링크를 함께 복사했어요");
      setMessageCopied(true);
      setTimeout(() => setMessageCopied(false), 1800);
    } else {
      notify("링크를 길게 눌러 직접 복사해주세요");
    }
    return ok;
  };

  const applyTemplate = (template) => {
    updateCompose({ title: template.title, body: template.body, error: "" });
    notify(`'${template.label}' 템플릿을 넣었어요. 마음대로 고쳐 써도 돼요`);
  };

  const shareLink = async () => {
    const link = compose.link;
    if (!link) return;
    const text = shareHeadline(link.payload);
    if (isTossEnv()) {
      const sent = await sendTossShare(shareMessage(link.payload, link.url));
      if (sent) return;
    }
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: "뛰는 사신 — 마음이 달려가는 편지",
          text,
          url: link.url,
        });
        return;
      } catch (error) {
        if (error?.name === "AbortError") return;
      }
    }
    await copyLink();
  };

  const link = compose.link;
  const linkSummary = link
    ? `${link.payload.s} → ${link.payload.r}\n${link.payload.o.n} → ${link.payload.d.n}\n${modeSummary(compose.timeMode, link.payload.du)} · 링크 ${link.url.length}자`
    : "";

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      hasTextField
      expandBottomSheet
      maxHeight="90vh"
      expandedMaxHeight="94vh"
      ariaLabelledBy="compose-title"
      header={
        <div className="sheet-head">
          <BottomSheet.Header>
            <span id="compose-title">
              {editing ? "편지 쓰기" : "편지가 출발할 준비가 됐어요"}
            </span>
          </BottomSheet.Header>
          <button
            type="button"
            className="sheet-close"
            aria-label="편지 쓰기 닫기"
            onClick={onClose}
          >
            <Icon name="close" size={20} />
          </button>
        </div>
      }
      cta={
        editing ? (
          <BottomSheet.CTA
            onClick={generate}
            disabled={compose.busy}
            loading={compose.busy}
          >
            공유 링크 만들기
          </BottomSheet.CTA>
        ) : (
          <BottomSheet.CTA onClick={shareLink}>
            공유하기
          </BottomSheet.CTA>
        )
      }
    >
      <div className="compose-body">
        {editing ? (
          <>
            <p className="sheet-sub">링크 하나면 마음이 달려갑니다</p>

            <div className="field-row">
              <TextField
                variant="box"
                label="보내는 사람"
                labelOption="sustain"
                placeholder="예: 원희"
                maxLength={LIMITS.name}
                value={compose.sender}
                onChange={(event) =>
                  updateCompose({ sender: event.target.value, error: "" })
                }
              />
              <TextField
                variant="box"
                label="받는 사람"
                labelOption="sustain"
                placeholder="예: 지영"
                maxLength={LIMITS.name}
                value={compose.recipient}
                onChange={(event) =>
                  updateCompose({ recipient: event.target.value, error: "" })
                }
              />
            </div>

            <section className="route-picker" aria-label="출발지와 도착지">
              <div
                className={`endpoint-card${activeEndpoint === "origin" ? " is-active" : ""}`}
                id="ep-origin"
              >
                <span className="stop-dot home-dot" />
                <div className="ep-copy">
                  <small>출발지</small>
                  <strong id="c-origin-name">
                    {compose.origin?.n || "출발지를 정해주세요"}
                  </strong>
                </div>
                <button
                  type="button"
                  className="ep-change"
                  data-endpoint="origin"
                  onClick={() => openPlacePanel("origin")}
                >
                  변경
                </button>
              </div>
              <div
                className={`endpoint-card${activeEndpoint === "dest" ? " is-active" : ""}`}
                id="ep-dest"
              >
                <span className="stop-dot station-dot" />
                <div className="ep-copy">
                  <small>도착지</small>
                  <strong id="c-dest-name">
                    {compose.dest?.n || "도착지를 정해주세요"}
                  </strong>
                </div>
                <button
                  type="button"
                  className="ep-change"
                  data-endpoint="dest"
                  onClick={() => openPlacePanel("dest")}
                >
                  변경
                </button>
              </div>

              {activeEndpoint && (
                <div id="place-panel" className="place-panel">
                  <div className="place-panel-head">
                    <strong id="place-panel-title">
                      {activeEndpoint === "origin"
                        ? "출발지 찾기"
                        : "도착지 찾기"}
                    </strong>
                    <button
                      type="button"
                      id="place-panel-close"
                      className="icon-button"
                      aria-label="장소 찾기 닫기"
                      onClick={closePlacePanel}
                    >
                      <Icon name="close" size={18} />
                    </button>
                  </div>
                  <div className="place-search-row">
                    <SearchField
                      placeholder="장소 검색 (예: 서울역, 경복궁)"
                      aria-label="장소 검색"
                      value={compose.search}
                      onChange={(event) => onSearchChange(event.target.value)}
                    />
                  </div>
                  <div className="place-buttons">
                    <Button
                      type="button"
                      id="c-geolocate"
                      size="small"
                      variant="weak"
                      color="primary"
                      onClick={useMyLocation}
                    >
                      <span className="btn-with-icon">
                        <Icon name="locate" size={15} />
                        내 위치
                      </span>
                    </Button>
                    <Button
                      type="button"
                      id="c-pick-map"
                      size="small"
                      variant="weak"
                      color="dark"
                      onClick={() => onPickMap(activeEndpoint)}
                    >
                      <span className="btn-with-icon">
                        <Icon name="pin" size={15} />
                        지도에서 직접 찍기
                      </span>
                    </Button>
                    <Button
                      type="button"
                      id="c-place-cancel"
                      size="small"
                      variant="weak"
                      color="dark"
                      onClick={closePlacePanel}
                    >
                      닫기
                    </Button>
                  </div>
                  {compose.searchStatus && (
                    <div
                      id="c-search-status"
                      className="place-status"
                      role="status"
                    >
                      {compose.searchStatus}
                    </div>
                  )}
                  <ul id="c-results" className="place-results">
                    {compose.results.map((result, index) => (
                      <li key={`${result.name}-${index}`}>
                        <button
                          type="button"
                          className="place-result"
                          data-index={index}
                          onClick={() => choosePlace(result)}
                        >
                          <span className="place-pin">
                            <Icon name="pin" size={18} />
                          </span>
                          <span className="place-copy">
                            <strong>{result.name}</strong>
                            <small>{result.full}</small>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="preset-row" aria-label="빠른 경로">
                {PRESET_LIST.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="chip preset"
                    data-preset={preset.id}
                    onClick={() => applyPreset(preset)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </section>

            <section className="template-picker" aria-label="편지 상황 템플릿">
              <div className="template-head">
                <span className="section-label">상황으로 시작하기</span>
                <small>누르면 제목과 본문이 채워져요</small>
              </div>
              <div id="c-templates" className="template-row">
                {LETTER_TEMPLATES.map((template) => (
                  <button
                    key={template.id}
                    type="button"
                    className={`chip template-chip${compose.title === template.title && compose.body === template.body ? " is-selected" : ""}`}
                    data-template={template.id}
                    onClick={() => applyTemplate(template)}
                  >
                    {template.label}
                  </button>
                ))}
              </div>
            </section>

            <TextField
              variant="box"
              label="편지 제목"
              labelOption="sustain"
              placeholder="예: 제주 가는 길에"
              maxLength={LIMITS.title}
              value={compose.title}
              onChange={(event) =>
                updateCompose({ title: event.target.value, error: "" })
              }
            />

            <div className="body-field">
              <TextArea
                variant="box"
                label="편지 본문"
                labelOption="sustain"
                placeholder="전하고 싶은 마음을 적어주세요"
                maxLength={LIMITS.body}
                minHeight={108}
                value={compose.body}
                onChange={(event) =>
                  updateCompose({ body: event.target.value, error: "" })
                }
              />
              <span id="c-body-count" className="body-count">
                {compose.body.length} / {LIMITS.body}
              </span>
            </div>

            <section className="seal-picker" aria-label="봉투 인장 선택">
              <div className="section-label">봉투 인장</div>
              <div
                id="c-seals"
                className="seal-row"
                role="radiogroup"
                aria-label="봉투 인장"
              >
                {SEALS.map((seal) => (
                  <button
                    key={seal.id}
                    type="button"
                    role="radio"
                    aria-checked={(compose.seal || DEFAULT_SEAL_ID) === seal.id}
                    aria-label={seal.label}
                    className={`seal-option${(compose.seal || DEFAULT_SEAL_ID) === seal.id ? " is-selected" : ""}`}
                    data-seal={seal.id}
                    onClick={() => updateCompose({ seal: seal.id })}
                  >
                    <span className="seal-symbol">{seal.symbol}</span>
                  </button>
                ))}
                <span className="seal-hint">도착한 편지 봉투에 찍혀요</span>
              </div>
            </section>

            <section className="character-picker" aria-label="전령 캐릭터 선택">
              <div className="section-label">전령 캐릭터</div>
              <div className="character-row">
                <div className="character-preview-box">
                  <canvas
                    ref={setCanvasEl}
                    id="c-preview"
                    className="character-preview"
                    width="96"
                    height="96"
                    aria-label="선택한 전령 미리보기"
                  />
                </div>
                <div
                  id="c-characters"
                  className="character-chips"
                  role="radiogroup"
                  aria-label="전령 캐릭터"
                >
                  {CHARACTER_LIST.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      aria-checked={item.id === compose.character}
                      className={`char-chip${item.id === compose.character ? " is-selected" : ""}`}
                      data-character={item.id}
                      onClick={() => updateCompose({ character: item.id })}
                    >
                      <span
                        className="char-avatar"
                        dangerouslySetInnerHTML={{ __html: avatarSvg(item.id) }}
                      />
                      <span className="char-copy">
                        <strong>{item.name}</strong>
                        <small>{item.tagline}</small>
                      </span>
                      <span className="char-check">
                        <Icon name="check" size={16} />
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <section className="time-picker" aria-label="이동 속도 선택">
              <div className="section-label">이동 속도</div>
              <SegmentedControl
                value={compose.timeMode}
                onChange={(value) =>
                  updateCompose({ timeMode: value, error: "" })
                }
                size="small"
              >
                {TIME_MODES.map((mode) => (
                  <SegmentedControl.Item key={mode.id} value={mode.id}>
                    {TIME_SHORT[mode.id] || mode.label}
                  </SegmentedControl.Item>
                ))}
              </SegmentedControl>
              <p className="time-detail">{timeDetail(compose.timeMode)}</p>
              <p id="c-eta" className="time-eta">
                <Icon name="clock" size={13} />
                <span>{composeEtaText(compose.timeMode, { distanceMeters: composeDistance })}</span>
              </p>
            </section>

            {compose.error && (
              <p id="compose-error" className="compose-error" role="alert">
                {compose.error}
              </p>
            )}
          </>
        ) : (
          <div id="compose-link" className="compose-link">
            <p className="sheet-sub">이 링크를 받는 사람에게 보내주세요</p>
            <div className="link-success">
              <span className="link-success-icon">
                <Icon name="check" size={20} strokeWidth={2.4} />
              </span>
              <div>
                <strong>편지가 링크 안에 담겼어요</strong>
                <small>링크를 누르면 전령이 달려갑니다</small>
              </div>
            </div>

            {link && (
              <div
                id="c-share-preview"
                className="share-preview"
                aria-label="받는 사람에게 보일 미리보기"
              >
                <div className="share-preview-label">받는 사람에게 이렇게 보여요</div>
                <div className="share-og">
                  <img
                    className="share-og-image"
                    src={`${import.meta.env.BASE_URL}og-image.png`}
                    alt=""
                  />
                  <div className="share-og-copy">
                    <small>뛰는 사신</small>
                    <strong id="c-share-headline">
                      {shareHeadline(link.payload)}
                    </strong>
                    <span id="c-share-meta">
                      {shareMetaText(link.payload)}
                    </span>
                  </div>
                </div>
                <div className="share-bubble">
                  <span className="share-bubble-icon" aria-hidden="true">
                    <Icon name="mail" size={16} />
                  </span>
                  <span className="share-bubble-copy">
                    <strong>{link.payload.t}</strong>
                    <small>
                      {link.payload.s} → {link.payload.r} ·{" "}
                      {shareMetaText(link.payload)}
                    </small>
                  </span>
                </div>
              </div>
            )}

            <div className="link-box">
              <input
                id="c-link-url"
                type="text"
                readOnly
                value={link?.url || ""}
                aria-label="공유 링크"
                onFocus={(event) => event.target.select()}
              />
              <button type="button" id="c-copy" onClick={copyLink}>
                {copied ? "복사됨" : "복사"}
              </button>
            </div>
            <p id="c-link-summary" className="link-summary">
              {linkSummary}
            </p>

            <Button
              id="c-copy-message"
              type="button"
              size="medium"
              color="primary"
              variant="weak"
              display="block"
              onClick={copyShareMessage}
            >
              <span className="btn-with-icon">
                <Icon name="copy" size={16} />
                {messageCopied ? "복사됐어요!" : "메시지와 링크 함께 복사"}
              </span>
            </Button>

            <div className="link-actions">
              <Button
                id="c-view"
                type="button"
                size="medium"
                color="dark"
                variant="weak"
                display="block"
                onClick={() => link && onView(link.webUrl)}
              >
                <span className="btn-with-icon">
                  <Icon name="send" size={16} />
                  내 화면에서 미리 보기
                </span>
              </Button>
              <Button
                id="c-again"
                type="button"
                size="medium"
                color="dark"
                variant="weak"
                display="block"
                onClick={onAgain}
              >
                <span className="btn-with-icon">
                  <Icon name="compose" size={16} />
                  새 편지 쓰기
                </span>
              </Button>
            </div>

            {link && (
              <ul id="c-link-notice" className="link-notice">
                <li>
                  편지 내용은 서버가 아닌 링크 안에 담겨 있어요. 링크를
                  받은 사람만 열 수 있어요.
                </li>
                <li>
                  {link.payload.md === "realtime"
                    ? `지금부터 ${formatDuration(link.payload.du)} 뒤 도착해요. 링크를 늦게 열어도 흐른 시간만큼 달려 있거나 이미 도착해 있어요.`
                    : "미리보기 모드는 링크를 열면 45초 동안 전령이 달려서 도착해요."}
                </li>
                <li>
                  링크에는 만료 기간이 없어요. 민감한 내용은 보내기 전에 한 번
                  더 확인해 주세요.
                </li>
              </ul>
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}

// createCharacterPreview 는 WebGL 실패 시 renderer 없이 반환한다(available false).
function createCharacterPreviewSafe(canvas) {
  try {
    return createCharacterPreview(canvas);
  } catch {
    return null;
  }
}
