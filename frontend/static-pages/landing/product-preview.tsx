import { Waves } from "../components/brand";
import type { LandingCopy } from "./copy";

const slots = ["10:15", "12:00", "14:30"];
const rooms = ["312", "204", "405"];

export function ScheduleRows({ text }: { text: LandingCopy }) {
  return <ul className="schedule-rows">
    {text.lessons.map((item, i) => <li key={item}>
      <time>{slots[i]}</time><strong>{item}</strong><span>{rooms[i]}</span>
    </li>)}
  </ul>;
}

export function ProductPreview({ text }: { text: LandingCopy }) {
  return <figure className="product-window" aria-label={text.previewName + " · " + text.demo}>
    <figcaption className="product-top">
      <div className="product-lockup"><Waves /><strong>{text.brand}</strong><span>{text.previewName}</span></div>
      <span className="demo-mark">{text.demo}</span>
    </figcaption>
    <div className="product-app">
      <div className="product-sidebar" aria-hidden="true">
        {text.previewNav.map((item, i) => <div className={i === 0 ? "product-nav-current" : undefined} key={item}>
          <span>{["⌂", "▤", "☑", "✧", "◌"][i]}</span>{item}
        </div>)}
      </div>
      <div className="product-content">
        <div className="product-heading">
          <strong>{text.previewNav[0]}</strong>
          <span>{text.previewDay}</span>
        </div>
        <div className="product-grid">
          <div className="product-schedule">
            <div className="next-class">
              <div><span>{text.nextLesson}</span><strong>{text.lesson}</strong></div>
              <div><time>{text.time}</time><span>{text.room}</span></div>
            </div>
            <div className="product-schedule-list">
              <strong>{text.today}</strong>
              <ScheduleRows text={text} />
            </div>
          </div>
          <div className="product-aside">
            <div><strong>{text.tasks}</strong><p><span className="check-box" />{text.task}</p></div>
            <div className="product-assistant"><strong><span aria-hidden="true">✧ </span>{text.assistant}</strong><p>{text.prompt}</p></div>
            <div className="product-messages"><strong>{text.messages}</strong><p><span className="avatar" aria-hidden="true" />{text.message}</p></div>
          </div>
        </div>
      </div>
    </div>
  </figure>;
}

export function FlowLines() {
  return <svg className="hero-flow" viewBox="0 0 1440 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true" fill="none">
    <path d="M-140 650C90 645 214 495 451 495C720 495 779 651 1024 651C1230 651 1352 512 1580 506"
      stroke="currentColor" strokeWidth="1" />
    <path d="M-140 681C90 676 214 526 451 526C720 526 779 682 1024 682C1230 682 1352 543 1580 537"
      stroke="currentColor" strokeWidth="1" />
    <path d="M-140 712C90 707 214 557 451 557C720 557 779 713 1024 713C1230 713 1352 574 1580 568"
      stroke="currentColor" strokeWidth="1" />
  </svg>;
}
