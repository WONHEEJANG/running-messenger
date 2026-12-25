import { BottomSheet } from "@toss/tds-mobile";
import Icon from "./icons.jsx";

export default function MailboxSheet({
  open,
  mailbox,
  onClose,
  onOpen,
  onDelete,
}) {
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
        {mailbox.length === 0 ? (
          <div className="mailbox-empty">
            아직 주고받은 편지가 없어요.
            <br />
            첫 편지를 보내보세요.
          </div>
        ) : (
          <ul id="mailbox-list" className="mailbox-list">
            {mailbox.map((item, index) => (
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
                      {item.sender} → {item.recipient} · {item.origin} →{" "}
                      {item.dest}
                    </small>
                  </span>
                  <span className="mailbox-arrow">
                    <Icon name="chevron" size={18} />
                  </span>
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
              </li>
            ))}
          </ul>
        )}
      </div>
    </BottomSheet>
  );
}
