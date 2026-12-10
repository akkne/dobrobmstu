import type { LandingCopy } from "./copy";
import { ScheduleRows } from "./product-preview";

function Calendar({ text }: { text: LandingCopy }) {
  return <div className="feature-window calendar-mini">
    <div className="mini-bar"><strong>{text.previewDay}</strong><span aria-hidden="true">‹ &nbsp; ›</span></div>
    <div className="mini-week">
      {text.week.map((day, i) => <div className={i === 2 ? "mini-current" : undefined} key={day}><span>{day}</span><strong>{i + 7}</strong></div>)}
    </div>
    <ScheduleRows text={text} />
  </div>;
}

function TaskList({ text }: { text: LandingCopy }) {
  return <div className="feature-window task-mini">
    <div className="mini-bar"><strong>{text.tasks}</strong><span>1 / 3</span></div>
    <div className="mini-progress"><span /></div>
    <ul>{[text.task, ...text.moreTasks].map((task, i) => <li key={task}>
      <span className={i === 1 ? "check-box mini-done" : "check-box"}>{i === 1 ? "✓" : ""}</span><strong>{task}</strong>
    </li>)}</ul>
  </div>;
}

function Assistant({ text }: { text: LandingCopy }) {
  return <div className="feature-window assistant-mini">
    <div className="mini-bar"><strong>✧ {text.assistant}</strong></div>
    <p className="mini-question">{text.prompt}</p>
    <div className="mini-answer"><span>✧</span><strong>14:30 · {text.lessons[2]}</strong></div>
  </div>;
}

function Chat({ text }: { text: LandingCopy }) {
  return <div className="feature-window chat-mini">
    <div className="mini-bar"><strong><span className="avatar" />{text.message}</strong></div>
    <div className="mini-conversation"><p>{text.chatLine}</p><p>{text.chatReply}</p></div>
  </div>;
}

function Lecture({ text }: { text: LandingCopy }) {
  return <div className="lecture-mini">
    <strong>{text.lectureTitle}</strong>
    <div className="lecture-slide"><span /><span /><span /></div>
    <div className="lecture-controls"><span>◉</span><span>▣</span><span>⊙</span></div>
  </div>;
}

function Notification({ text }: { text: LandingCopy }) {
  return <div className="feature-window notice-mini">
    <span aria-hidden="true">↪</span><div><strong>{text.noticeTitle}</strong><p>14:30 · {text.room}</p></div>
  </div>;
}

function Request({ text }: { text: LandingCopy }) {
  return <div className="feature-window request-mini">
    <strong>{text.requestTitle}</strong>
    <div><span>{text.received}</span><span>{text.reviewing}</span></div>
  </div>;
}

export const featureVisuals = [Calendar, TaskList, Assistant, Chat, Lecture, Notification, Request];
