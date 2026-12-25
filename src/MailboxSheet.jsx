import { useEffect, useState } from "react";
import { BottomSheet } from "@toss/tds-mobile";
import Icon from "./icons.jsx";

const FILTERS = [
  { id: "all", label: "전체" },
  { id: "sent", label: "보낸 편지" },
  { id: "received", label: "받은 편지" },
];

export default function MailboxSheet({
  open,
  mailbox,
  onClose,
  onOpen,
  onDelete,
  onResend,
}) {
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    if (open) setFilter("all");
  }, [open]);

  const sentCount = mailbox.filter((item) => item.direction === "sent").length;
  const receivedCount = mailbox.length - sentCount;
  const counts = { all: mailbox.length, sent: sentCount, received: receivedCount };
  const visible =
    filter === "all"
      ? mailbox
      : mailbox.filter((item) => item.direction === filter);

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      maxHeight="82vh"
      expandBottomSheet
      ariaLabelledBy="mailbox-title"
      header={
        <div className="sheet-head">
          <BottomSheet.Header>
            <span id="mailbox-title">우편함</span>
          </BottomSheet.Header>
          <button
            type="button"
            id="mailbox-close"
            className="sheet-close"
            aria-label="우편함 닫기"
            onClick={onClose}
          >
            <Icon name="close" size={20} />
          </button>
        </div>
      }
    >
      <div className="mailbox-body">
        <p className="sheet-sub">최근 10통까지 이 기기에 저장돼요</p>
        <div className="mailbox-filters" role="tablist" aria-label="우편함 구분">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={filter === item.id}
              className={`mailbox-filter${filter === item.id ? " is-selected" : ""}`}
              data-mailbox-filter={item.id}
              onClick={() => setFilter(item.id)}
            >
              <span>{item.label}</span>
              <span className="mailbox-filter-count">{counts[item.id]}</span>
            </button>
          ))}
        </div>
        {visible.length === 0 ? (
          <div className="mailbox-empty">
            {mailbox.length === 0 ? (
              <>
                아직 주고받은 편지가 없어요.
                <br />
                첫 편지를 보내보세요.
              </>
            ) : (
              <>
                이 우편함에는 아직 편지가 없어요.
                <br />
                다른 탭에서 확인해 보세요.
              </>
            )}
          </div>
        ) : (
          <ul id="mailbox-list" className="mailbox-list">
            {visible.map((item, index) => (
              <li key={item.id} className="mailbox-row">
                <button
                  type="button"
                  className="mailbox-item"
                  data-index={index}
                  onClick={() => onOpen(item)}
                >
                  <span className={`mailbox-dir ${item.direction}`}>
                    {item.direction === "sent" ? "보냄" : "받음"}
                  </span>
                  <span className="mailbox-copy">
                    <strong>{item.title}</strong>
                    <small>
                      {item.origin} → {item.dest}
                    </small>
                  </span>
                  <span className="mailbox-arrow">
                    <Icon name="chevron" size={18} />
                  </span>
                </button>
                <div className="mailbox-actions">
                  <button
                    type="button"
                    className="mailbox-resend"
                    data-index={index}
                    aria-label={`${item.title} ${item.direction === "sent" ? "다시 보내기" : "답장 쓰기"}`}
                    onClick={() => onResend?.(item)}
                  >
                    <Icon
                      name={item.direction === "sent" ? "refresh" : "reply"}
                      size={16}
                    />
                    <span>{item.direction === "sent" ? "다시" : "답장"}</span>
                  </button>
                  <button
                    type="button"
                    className="mailbox-delete"
                    data-index={index}
                    aria-label={`${item.title} 삭제`}
                    onClick={() => onDelete?.(item.id)}
                  >
                    <Icon name="trash" size={18} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </BottomSheet>
  );
}
