import { BottomSheet, Button } from "@toss/tds-mobile";
import { LIMITS, formatDuration, sealSymbol } from "./payload.js";
import { distanceText } from "./journey.js";
import Icon from "./icons.jsx";

export default function LetterSheet({
  open,
  context,
  routeDistance,
  onClose,
  onReply,
  onRestart,
}) {
  if (!context) return null;
  const p = context.payload;
  const shared = context.kind === "shared";
  const totalSeconds = context.kind === "demo" ? LIMITS.previewSeconds : p.du;

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      maxHeight="88vh"
      expandBottomSheet
      ariaLabelledBy="letter-title"
      header={
        <div className="sheet-head letter-head">
          <span className="delivered-label">
            <i />
            도착한 편지
          </span>
          <button
            type="button"
            id="close-letter"
            className="sheet-close"
            aria-label="편지 닫기"
            onClick={onClose}
          >
            <Icon name="close" size={20} />
          </button>
        </div>
      }
    >
      <div className="letter-sheet">
        <div className="envelope" aria-hidden="true">
          <div className="envelope-letter" />
          <div className="envelope-flap" />
          <div className="envelope-front" />
          <div className="envelope-seal" id="letter-seal">
            {sealSymbol(p.seal)}
          </div>
        </div>
        <p className="letter-kicker" id="letter-kicker">
          {p.d.n}에 마음이 도착했어요
        </p>
        <h2 id="letter-title">{p.t}</h2>
        <p className="letter-text" id="letter-body">
          {p.b}
        </p>
        <dl className="letter-meta">
          <div>
            <dt>보낸 사람</dt>
            <dd id="letter-sender">{p.s}</dd>
          </div>
          <div>
            <dt>받는 사람</dt>
            <dd id="letter-recipient">{p.r}</dd>
          </div>
          <div className="wide">
            <dt>배달 경로</dt>
            <dd id="letter-route">
              {p.o.n} → {p.d.n}
            </dd>
          </div>
          <div className="wide">
            <dt>배달 기록</dt>
            <dd id="letter-stats">
              총 {distanceText(routeDistance)} · {formatDuration(totalSeconds)}
            </dd>
          </div>
        </dl>
        <p className="letter-sign" id="letter-sign">
          {shared ? `— ${p.s} 드림` : `${p.o.n}에서, 마음을 담아`}
          <span className="letter-sign-seal" aria-hidden="true">
            {sealSymbol(p.seal)}
          </span>
        </p>
        <div className="letter-actions">
          <Button
            id="letter-reply"
            type="button"
            color="primary"
            variant="fill"
            display="block"
            onClick={onReply}
          >
            <span className="btn-with-icon">
              <Icon name="reply" size={18} strokeWidth={2.1} />
              나도 답장 보내기
            </span>
          </Button>
          <Button
            id="letter-restart"
            type="button"
            color="dark"
            variant="weak"
            display="block"
            onClick={onRestart}
          >
            <span className="btn-with-icon">
              <Icon name="refresh" size={17} />
              <span id="letter-restart-label">
                {shared ? "다시 보기" : "다시 달리기"}
              </span>
            </span>
          </Button>
        </div>
      </div>
    </BottomSheet>
  );
}
