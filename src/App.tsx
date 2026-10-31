import { useEffect, useState } from "react";
import { AccountingPage } from "./components/AccountingPage";
import { ActivityPage } from "./components/ActivityPage";
import { BottomBar } from "./components/BottomBar";
import { DiscordPage } from "./components/DiscordPage";
import { EventsPage } from "./components/EventsPage";
import { FulfilmentPage } from "./components/FulfilmentPage";
import { Header } from "./components/Header";
import { useCsvImport } from "./components/ImportCsv";
import { LandmarksPage } from "./components/LandmarksPage";
import { Logo } from "./components/Logo";
import { NoteEditorModal } from "./components/NoteEditorModal";
import { PatronsPage } from "./components/PatronsPage";
import { PickerPage } from "./components/PickerPage";
import {
  AboutModal, AccountMenu, CleanupModal, HistoryModal,
  PatreonLinkModal, VersionsModal, WelcomeModal,
} from "./components/popups";
import { RevenuePage } from "./components/RevenuePage";
import { RewardsPage } from "./components/RewardsPage";
import { ScrollPage } from "./components/ScrollPage";
import { SettingsModal } from "./components/SettingsModal";
import { Sidebar } from "./components/Sidebar";
import { ToastProvider } from "./components/toast";
import { StoreProvider, useStore } from "./data/store";

type Popup = "settings" | "cleanup" | "versions" | "welcome"
  | "patreon-link" | "account-menu" | "history" | "about" | null;

function Shell() {
  const { loading, settings, setSettings, undo, redo } = useStore();
  const [page, setPage] = useState("Patrons");
  const [popup, setPopup] = useState<Popup>(null);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [welcomeShown, setWelcomeShown] = useState(false);
  const [startApplied, setStartApplied] = useState(false);
  const { pick: pickCsv, confirmModal } = useCsvImport();

  // first run: show the welcome card once the store has loaded,
  // and land on the user's start tab
  useEffect(() => {
    if (loading) return;
    if (!startApplied) {
      setStartApplied(true);
      if (settings.startTab && settings.startTab !== "Patrons") {
        setPage(settings.startTab);
      }
    }
    if (!settings.welcomed && !welcomeShown) {
      setWelcomeShown(true);
      setPopup("welcome");
    }
  }, [loading, settings, welcomeShown, startApplied]);

  // global undo/redo
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!e.ctrlKey) return;
      const k = e.key.toLowerCase();
      const typing = (e.target as HTMLElement)?.tagName === "INPUT"
        || (e.target as HTMLElement)?.tagName === "TEXTAREA";
      if (typing) return;
      if (k === "z") { e.preventDefault(); undo(); }
      if (k === "y") { e.preventDefault(); redo(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [undo, redo]);

  const close = () => {
    if (popup === "welcome") setSettings({ welcomed: true });
    setPopup(null);
  };

  if (loading) {
    return (
      <div className="grid h-full place-items-center">
        <div className="flex flex-col items-center gap-3">
          <Logo size={56} />
          <div className="text-[13px] text-ink-muted">Loading your data…</div>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="flex min-h-0 flex-1">
        <Sidebar page={page} onPick={setPage}
          onLogo={() => setPopup("about")} />
        <div className="flex min-w-0 flex-1 flex-col">
          <Header
            onPatreon={() => setPopup("patreon-link")}
            onAccount={() => setPopup("account-menu")}
          />
          <main className="min-h-0 flex-1">
            {page === "Patrons" ? (
              <PatronsPage onNote={setNoteFor} />
            ) : page === "Fulfilment" ? (
              <FulfilmentPage onNote={setNoteFor}
                onCleanup={() => setPopup("cleanup")} />
            ) : page === "Rewards" ? (
              <RewardsPage />
            ) : page === "Scroll" ? (
              <ScrollPage />
            ) : page === "Picker" ? (
              <PickerPage />
            ) : page === "Events" ? (
              <EventsPage />
            ) : page === "Landmarks" ? (
              <LandmarksPage />
            ) : page === "Discord" ? (
              <DiscordPage />
            ) : page === "Accounting" ? (
              <AccountingPage />
            ) : page === "Activity" ? (
              <ActivityPage />
            ) : (
              <RevenuePage />
            )}
          </main>
        </div>
      </div>
      <BottomBar
        onSettings={() => setPopup("settings")}
        onVersions={() => setPopup("versions")}
        onHistory={() => setPopup("history")}
      />
      {popup === "settings" && (
        <SettingsModal onClose={close} onImport={pickCsv} />
      )}
      {popup === "cleanup" && <CleanupModal onClose={close} />}
      {popup === "versions" && <VersionsModal onClose={close} />}
      {popup === "welcome" && (
        <WelcomeModal onClose={close}
          onLink={() => { setSettings({ welcomed: true }); setPopup("patreon-link"); }}
          onImport={() => { setSettings({ welcomed: true }); setPopup(null); pickCsv(); }} />
      )}
      {popup === "patreon-link" && (
        <PatreonLinkModal onClose={close} onImport={() => { setPopup(null); pickCsv(); }} />
      )}
      {popup === "account-menu" && <AccountMenu onClose={close} />}
      {popup === "history" && <HistoryModal onClose={close} />}
      {popup === "about" && <AboutModal onClose={close} />}
      {noteFor && (
        <NoteEditorModal patronId={noteFor} onClose={() => setNoteFor(null)} />
      )}
      {confirmModal}
    </>
  );
}

function Themed() {
  const { settings } = useStore();
  return (
    <div className={settings.dark ? "dark" : ""}>
      <div className="relative flex h-screen flex-col bg-shell text-ink">
        <ToastProvider>
          <Shell />
        </ToastProvider>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Themed />
    </StoreProvider>
  );
}
