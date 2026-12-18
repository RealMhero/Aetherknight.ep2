import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MessageSquare, Minimize2, Smile } from 'lucide-react';
import type { ChatChannel, ChatMessage } from '../../shared/multiplayer';
import { censorChatMessage } from '../../shared/moderation';

interface ChatRoomBoxProps {
  messages: ChatMessage[];
  wsConnected: boolean;
  onlineCount: number;
  onSendChat: (channel: ChatChannel, text: string) => void;
  onSelectSender?: (senderName: string, senderId?: string) => void;
}

const CHAT_TABS: ReadonlyArray<{ id: ChatChannel; label: string }> = [
  { id: 'all', label: 'ทั้งหมด' },
  { id: 'system', label: 'ระบบ' },
  { id: 'world', label: 'โลก' },
  { id: 'guild', label: 'กิลด์' },
  { id: 'party', label: 'ปาร์ตี้' },
];

const CHANNEL_TAG: Record<ChatChannel, { label: string; colorClass: string }> = {
  all: { label: 'โลก', colorClass: 'text-sky-300' },
  system: { label: 'ระบบ', colorClass: 'text-amber-300' },
  world: { label: 'โลก', colorClass: 'text-amber-200' },
  guild: { label: 'กิลด์', colorClass: 'text-emerald-300' },
  party: { label: 'ปาร์ตี้', colorClass: 'text-fuchsia-300' },
};

export const ChatRoomBox: React.FC<ChatRoomBoxProps> = React.memo(
  ({ messages, wsConnected, onlineCount, onSendChat, onSelectSender }) => {
    const [activeTab, setActiveTab] = useState<ChatChannel>('all');
    const [draft, setDraft] = useState('');
    const [minimized, setMinimized] = useState(false);
    const listRef = useRef<HTMLDivElement | null>(null);

    const filteredMessages = useMemo(() => {
      if (activeTab === 'all') return messages.slice(-45);
      return messages.filter((m) => m.channel === activeTab).slice(-45);
    }, [messages, activeTab]);

    useEffect(() => {
      const el = listRef.current;
      if (!el) return;
      el.scrollTop = el.scrollHeight;
    }, [filteredMessages.length, activeTab, minimized]);

    const sendChannel: ChatChannel =
      activeTab === 'all' || activeTab === 'system' ? 'world' : activeTab;

    const handleSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const trimmed = censorChatMessage(draft.trim());
      if (!trimmed) return;
      onSendChat(sendChannel, trimmed);
      setDraft('');
    };

    if (minimized) {
      return (
        <div
          className="pointer-events-auto flex items-center gap-1.5 self-end"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => setMinimized(false)}
            className="knight-hud-ribbon flex items-center gap-1.5 rounded-t-md border border-[#b48947]/85 px-3 py-1 text-[11px] font-extrabold text-amber-100 shadow-lg hover:brightness-110"
            aria-label="เปิดช่องแชท"
          >
            <MessageSquare className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            <span>ช่องแชท</span>
            <span className="font-display rounded bg-amber-400/20 px-1 text-[9.5px] text-amber-200 tabular-nums">
              {onlineCount}
            </span>
          </button>
        </div>
      );
    }

    return (
      <div
        className="pointer-events-auto relative hidden w-full min-w-0 max-w-[clamp(250px,46vw,580px)] flex-col self-end min-[480px]:flex landscape:w-[clamp(250px,45vw,560px)]"
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        onKeyUp={(e) => e.stopPropagation()}
      >
        {/* Sliced Ornate Crown Title Header ("ช่องแชท" from 4390.png) */}
        <div className="pointer-events-none relative mx-auto -mb-[2px] z-10 w-[clamp(112px,18vw,210px)]">
          <img
            src="/ui/hud_4390/chat_title_crest.png"
            alt="ช่องแชท"
            draggable={false}
            className="block h-auto w-full select-none object-contain drop-shadow-[0_-2px_8px_rgba(0,0,0,0.8)]"
          />
        </div>

        {/* Ornate Forged Bronze Chat Container */}
        <div className="relative flex flex-col overflow-hidden rounded-[6px] border-2 border-[#a77e3e]/95 bg-[#100b07]/94 shadow-[inset_0_1px_0_rgba(254,232,174,0.28),inset_0_0_0_1px_rgba(120,86,38,0.5),0_10px_24px_rgba(0,0,0,0.9)]">
          {/* Corner Bronze Rivets */}
          <span aria-hidden="true" className="pointer-events-none absolute left-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-300/65" />
          <span aria-hidden="true" className="pointer-events-none absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-300/65" />

          {/* Top Bar: 5 Beveled Channel Tabs + Online / Minimize */}
          <div className="flex items-end justify-between gap-1.5 border-b border-[#9a7236]/70 bg-gradient-to-b from-[#2f2213] to-[#181109] px-2 pt-1.5">
            <div className="flex min-w-0 flex-1 items-end gap-1" role="tablist" aria-label="หมวดห้องแชท">
              {CHAT_TABS.map((t) => {
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(t.id)}
                    className={`min-w-fit flex-1 whitespace-nowrap rounded-t-[4px] border-x border-t px-1 py-[3px] text-[8.5px] font-extrabold leading-tight transition-all sm:px-1.5 sm:py-[4px] sm:text-[10.5px] ${
                      active
                        ? 'border-amber-200/95 bg-gradient-to-b from-[#ebd097] via-[#cca15c] to-[#8f662f] text-stone-950 shadow-[0_-1px_6px_rgba(251,191,36,0.3)]'
                        : 'border-[#7c5b2d]/75 bg-gradient-to-b from-[#332516] to-[#1b130b] text-amber-100/85 hover:text-amber-50'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            <div className="mb-1 flex shrink-0 items-center gap-1">
              <span
                className="flex items-center gap-0.5 text-[9px] font-bold text-emerald-200/90 tabular-nums"
                title={wsConnected ? 'เชื่อมต่อออนไลน์เรียลไทม์' : 'กำลังเชื่อมต่อเซิร์ฟเวอร์'}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${wsConnected ? 'bg-emerald-400' : 'bg-amber-400'}`}
                />
                <span>{onlineCount}</span>
              </span>
              <button
                type="button"
                onClick={() => setMinimized(true)}
                aria-label="ย่อช่องแชท"
                className="rounded p-1 text-amber-200/75 hover:bg-amber-400/15 hover:text-amber-100"
              >
                <Minimize2 className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Scrollable Message Stream */}
          <div
            ref={listRef}
            className="bag-scroll mx-1.5 mt-1 h-[clamp(60px,14dvh,128px)] overflow-y-auto rounded-[4px] border border-[#735329]/70 bg-black/65 px-2 py-1 text-[10.5px] leading-snug sm:text-[11.5px]"
            aria-live="polite"
          >
            {filteredMessages.length === 0 ? (
              <div className="py-2 text-center text-[10px] text-amber-200/45">
                ยังไม่มีข้อความในหมวดนี้ — ทักทายอัศวินคนอื่นได้เลย!
              </div>
            ) : (
              <div className="space-y-0.5">
                {filteredMessages.map((msg) => {
                  const tag = CHANNEL_TAG[msg.channel] ?? CHANNEL_TAG.world;
                  const isSystem = msg.channel === 'system';
                  const isGmMsg = Boolean(msg.isGm) && !isSystem;
                  return (
                    <div key={msg.id} className="break-words text-amber-50/95">
                      <span className={`font-extrabold ${tag.colorClass}`}>[{tag.label}] </span>
                      {!isSystem && (
                        <button
                          type="button"
                          onClick={() => onSelectSender?.(msg.senderName, msg.senderId)}
                          title="คลิกเพื่อเลือกเป้าหมายผู้เล่น"
                          className={`inline text-left hover:underline ${
                            isGmMsg
                              ? 'font-black text-red-400 drop-shadow-[0_0_6px_rgba(239,68,68,0.65)]'
                              : 'font-bold text-amber-200 hover:text-sky-200'
                          }`}
                        >
                          {isGmMsg ? '[GM] ' : ''}Lv.{msg.senderLevel} {msg.senderName}:{' '}
                        </button>
                      )}
                      <span
                        className={
                          isSystem
                            ? 'text-amber-100/85'
                            : isGmMsg
                              ? 'font-bold text-red-400 drop-shadow-[0_0_5px_rgba(239,68,68,0.5)]'
                              : 'text-amber-50/90'
                        }
                      >
                        {isSystem ? msg.text : censorChatMessage(msg.text)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bottom Input Bar ("ป้อนข้อความ..." + Sliced Ornate "ส่ง" Button from 4390.png) */}
          <form
            onSubmit={handleSubmit}
            className="mx-1.5 my-1 flex items-center gap-1.5 rounded-[4px] border border-[#7a5a2f]/80 bg-[#181109]/95 px-2 py-[3px]"
          >
            <Smile className="h-3.5 w-3.5 shrink-0 text-amber-400/75" aria-hidden="true" />
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={160}
              placeholder="ป้อนข้อความ..."
              aria-label="ป้อนข้อความแชท"
              onKeyDown={(e) => e.stopPropagation()}
              onKeyUp={(e) => e.stopPropagation()}
              className="min-w-0 flex-1 bg-transparent px-1 text-[10.5px] text-amber-50 placeholder:text-amber-200/45 focus:outline-none sm:text-[11.5px]"
            />
            <button
              type="submit"
              disabled={!draft.trim()}
              aria-label="ส่งข้อความ"
              className="tactile-hud-btn relative flex aspect-[172/65] h-[clamp(22px,4.8dvh,30px)] shrink-0 items-center justify-center rounded-[4px] transition-all hover:brightness-115 disabled:opacity-45"
            >
              <img
                src="/ui/hud_4390/chat_send_btn.png"
                alt="ส่ง"
                draggable={false}
                className="h-full w-full select-none object-contain"
              />
            </button>
          </form>
        </div>
      </div>
    );
  },
);
