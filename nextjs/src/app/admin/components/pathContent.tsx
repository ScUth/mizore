"use client";

import * as React from "react";
import {
  Box,
  Card,
  CardActionArea,
  CardContent,
  Collapse,
  CssBaseline,
  Button,
  Divider,
  ListItemIcon,
  ListItemText,
  ListSubheader,
  Menu,
  MenuItem,
  Typography,
} from "@mui/material";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import FolderOutlinedIcon from "@mui/icons-material/FolderOutlined";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import CheckIcon from "@mui/icons-material/Check";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import SortIcon from "@mui/icons-material/Sort";
import ViewAgendaOutlinedIcon from "@mui/icons-material/ViewAgendaOutlined";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAppContext } from "@/context/AppContext";
import AddPathDialog from "@/components/sidebar/addpath";
import Sidebar, { APPBAR_HEIGHT } from "../../../components/sidebar";

const drawerWidth = 240;

function getItemName(item: unknown) {
  if (typeof item === "string") return item;
  if (item && typeof item === "object") {
    const entry = item as { name?: unknown; path?: unknown };
    if (typeof entry.name === "string") return entry.name;
    if (typeof entry.path === "string") return entry.path;
  }
  return JSON.stringify(item);
}

function isFolder(item: unknown, name: string) {
  if (item && typeof item === "object") {
    const entry = item as {
      type?: unknown;
      kind?: unknown;
      isDirectory?: unknown;
    };
    if (
      entry.isDirectory === true ||
      entry.type === "directory" ||
      entry.kind === "directory"
    )
      return true;
    if (
      entry.isDirectory === false ||
      entry.type === "file" ||
      entry.kind === "file"
    )
      return false;
  }
  return !name.includes(".");
}

function normalizePath(path: string) {
  return path.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
}

function getParentPath(path: string) {
  const normalizedPath = normalizePath(path);
  const separatorIndex = normalizedPath.lastIndexOf("/");
  return separatorIndex < 0 ? "" : normalizedPath.slice(0, separatorIndex);
}
type SortDirection = "asc" | "desc";
type GroupField = "none" | "name" | "type";

type ListEntry = {
  item: unknown;
  name: string;
  folder: boolean;
  type: string;
};

type ListGroup = {
  key: string;
  label: string;
  entries: ListEntry[];
};

const nameCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

const FOLDER_TYPE = "File folder";
const NON_LETTER_GROUP = "#";

function getTypeLabel(name: string, folder: boolean) {
  if (folder) return FOLDER_TYPE;
  const dotIndex = name.lastIndexOf(".");
  if (dotIndex <= 0 || dotIndex === name.length - 1) return "File";
  return `${name.slice(dotIndex + 1).toUpperCase()} File`;
}

function getNameGroup(name: string) {
  const first = name.trim().charAt(0).toLocaleUpperCase();
  return /\p{L}/u.test(first) ? first : NON_LETTER_GROUP;
}

function applyDirection(result: number, direction: SortDirection) {
  return direction === "asc" ? result : -result;
}

// Folders always come before files, like Windows Explorer
function compareEntries(a: ListEntry, b: ListEntry, direction: SortDirection) {
  if (a.folder !== b.folder) return a.folder ? -1 : 1;
  return applyDirection(nameCollator.compare(a.name, b.name), direction);
}

// "#" and "File folder" groups lead in ascending order, trail in descending
function compareGroupKeys(a: string, b: string, direction: SortDirection) {
  const rank = (key: string) =>
    key === NON_LETTER_GROUP || key === FOLDER_TYPE ? 0 : 1;
  const result = rank(a) - rank(b) || nameCollator.compare(a, b);
  return applyDirection(result, direction);
}

function buildGroups(
  items: unknown[],
  sortDirection: SortDirection,
  groupField: GroupField,
  groupDirection: SortDirection,
): ListGroup[] {
  const entries = items
    .map((item) => {
      const name = getItemName(item);
      const folder = isFolder(item, name);
      return { item, name, folder, type: getTypeLabel(name, folder) };
    })
    .sort((a, b) => compareEntries(a, b, sortDirection));

  if (groupField === "none") {
    return [{ key: "all", label: "", entries }];
  }

  const groups = new Map<string, ListEntry[]>();
  for (const entry of entries) {
    const key = groupField === "name" ? getNameGroup(entry.name) : entry.type;
    const group = groups.get(key);
    if (group) group.push(entry);
    else groups.set(key, [entry]);
  }

  return [...groups.entries()]
    .sort(([a], [b]) => compareGroupKeys(a, b, groupDirection))
    .map(([key, groupEntries]) => ({
      key,
      label:
        groupField === "name" && key === NON_LETTER_GROUP
          ? "0–9 and symbols"
          : key,
      entries: groupEntries,
    }));
}

const GROUP_FIELD_LABELS: Record<GroupField, string> = {
  none: "None",
  name: "Name",
  type: "Type",
};

function DirectionIcon({ direction }: { direction: SortDirection }) {
  return direction === "asc" ? (
    <ArrowUpwardIcon fontSize="small" />
  ) : (
    <ArrowDownwardIcon fontSize="small" />
  );
}

function DirectionMenuItems({
  value,
  disabled = false,
  onChange,
}: {
  value: SortDirection;
  disabled?: boolean;
  onChange: (direction: SortDirection) => void;
}) {
  return (["asc", "desc"] as const).map((direction) => (
    <MenuItem
      key={direction}
      dense
      disabled={disabled}
      selected={!disabled && value === direction}
      onClick={() => onChange(direction)}
    >
      <ListItemIcon>
        <DirectionIcon direction={direction} />
      </ListItemIcon>
      <ListItemText>
        {direction === "asc" ? "Ascending" : "Descending"}
      </ListItemText>
      {!disabled && value === direction && (
        <CheckIcon fontSize="small" sx={{ ml: 2 }} />
      )}
    </MenuItem>
  ));
}

function GroupHeader({
  label,
  count,
  collapsed,
  onToggle,
}: {
  label: string;
  count: number;
  collapsed: boolean;
  onToggle: () => void;
}) {
  return (
    <Box
      component="button"
      type="button"
      onClick={onToggle}
      aria-expanded={!collapsed}
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        width: "100%",
        mb: 1,
        px: 0.5,
        py: 0.5,
        border: 0,
        borderRadius: 1,
        bgcolor: "transparent",
        color: "primary.main",
        font: "inherit",
        cursor: "pointer",
        textAlign: "left",
        "&:hover": { bgcolor: "action.hover" },
        "&:focus-visible": {
          outline: "2px solid",
          outlineColor: "primary.main",
        },
      }}
    >
      {collapsed ? (
        <ChevronRightIcon fontSize="small" />
      ) : (
        <ExpandMoreIcon fontSize="small" />
      )}
      <Typography variant="subtitle2" component="span" sx={{ flexShrink: 0 }}>
        {label}
        <Typography
          component="span"
          variant="subtitle2"
          color="text.secondary"
          sx={{ ml: 0.75 }}
        >
          ({count})
        </Typography>
      </Typography>
      <Divider sx={{ flexGrow: 1 }} />
    </Box>
  );
}

// Shared size so every card's preview area is identical
const THUMB_HEIGHT = 200;

function PdfCover({ filePath, name }: { filePath: string; name: string }) {
  const { request } = useAppContext();
  const containerRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const [previewUrl, setPreviewUrl] = React.useState("");
  const [status, setStatus] = React.useState<"idle" | "ready" | "error">(
    "idle",
  );
  const encodedPath = encodeURIComponent(normalizePath(filePath));

  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    setPreviewUrl("");
    setStatus("idle");
    let cancelled = false;
    let loadingTask: { destroy: () => Promise<void> } | null = null;
    let renderTask: { cancel: () => void } | null = null;
    let previewObjectUrl: string | null = null;
    const controller = new AbortController();

    const loadPreview = async () => {
      try {
        const cachedResponse = await request(`/api/previews/${encodedPath}`, {
          signal: controller.signal,
        });
        if (cachedResponse.ok) {
          const previewUrl = URL.createObjectURL(await cachedResponse.blob());
          if (cancelled) {
            URL.revokeObjectURL(previewUrl);
            return;
          }
          previewObjectUrl = previewUrl;
          setPreviewUrl(previewUrl);
          setStatus("ready");
          return;
        }
        if (cachedResponse.status !== 404) {
          throw new Error(
            `Failed to load cached PDF preview (${cachedResponse.status})`,
          );
        }

        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          "pdfjs-dist/build/pdf.worker.min.mjs",
          import.meta.url,
        ).toString();

        const response = await request(`/api/files/${encodedPath}`, {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`Failed to load PDF preview (${response.status})`);
        }
        const data = new Uint8Array(await response.arrayBuffer());
        if (cancelled) return;

        const task = pdfjs.getDocument({ data });
        loadingTask = task;
        const pdf = await task.promise;
        const page = await pdf.getPage(1); // cover page only
        if (cancelled) return;

        const canvas = canvasRef.current;
        if (!canvas) return;

        // Scale so the page width fills the card, sharp on HiDPI screens
        const baseViewport = page.getViewport({ scale: 1 });
        const targetWidth =
          container.clientWidth * (window.devicePixelRatio || 1);
        const viewport = page.getViewport({
          scale: targetWidth / baseViewport.width,
        });

        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const canvasContext = canvas.getContext("2d");
        if (!canvasContext) return;

        const render = page.render({ canvas, canvasContext, viewport });
        renderTask = render;
        await render.promise;
        if (cancelled) return;

        setStatus("ready");
        const preview = canvas.toDataURL("image/png");
        setPreviewUrl(preview);
        try {
          const saveResponse = await request(`/api/previews/${encodedPath}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ preview }),
            signal: controller.signal,
          });
          if (!saveResponse.ok) {
            throw new Error(
              `Failed to save PDF preview (${saveResponse.status})`,
            );
          }
        } catch (error) {
          if (!cancelled && !controller.signal.aborted) {
            console.error(`Failed to save PDF preview for "${name}"`, error);
          }
        }
      } catch (error) {
        if (!cancelled && !controller.signal.aborted) {
          console.error(`Failed to load PDF preview for "${name}"`, error);
          setStatus("error");
        }
      }
    };

    // Only load when the card scrolls near the viewport
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          observer.disconnect();
          void loadPreview();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(container);

    return () => {
      cancelled = true;
      controller.abort();
      observer.disconnect();
      renderTask?.cancel();
      void loadingTask?.destroy();
      if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
    };
  }, [encodedPath, name, request]);

  return (
    <Box
      ref={containerRef}
      role="img"
      aria-label={`${name} cover preview`}
      title={status === "error" ? `Preview unavailable for ${name}` : name}
      sx={{
        position: "relative",
        width: "100%",
        height: THUMB_HEIGHT,
        overflow: "hidden",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        bgcolor: "action.hover",
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "contain", // fit the whole page, no cropping
          objectPosition: "center", // center it in the box
          display: status === "ready" && !previewUrl ? "block" : "none",
        }}
      />
      {previewUrl && (
        <Box
          component="img"
          src={previewUrl}
          alt=""
          sx={{
            width: "100%",
            height: "100%",
            objectFit: "contain",
            objectPosition: "center",
          }}
        />
      )}
      {status !== "ready" && (
        <DescriptionOutlinedIcon color="action" sx={{ fontSize: 42 }} />
      )}
    </Box>
  );
}

export default function PathContent({
  selectedPath = "",
}: {
  selectedPath?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const {
    request,
    accessToken,
    currentPath,
    setCurrentPath,
    viewOptions,
    updateViewOptions,
  } = useAppContext();
  const { sortDirection, groupField, groupDirection } = viewOptions;
  const folderPath = searchParams.get("folder");
  const [openAddPathDialog, setOpenAddPathDialog] = React.useState(false);
  const [listItems, setListItems] = React.useState<unknown[]>([]);
  const [loadingList, setLoadingList] = React.useState(false);
  const [listError, setListError] = React.useState("");
  const [allowedSubpath, setAllowedSubpath] = React.useState(true);
  const [collapsedGroups, setCollapsedGroups] = React.useState<Set<string>>(
    () => new Set(),
  );
  const [sortMenuAnchor, setSortMenuAnchor] =
    React.useState<HTMLElement | null>(null);
  const [groupMenuAnchor, setGroupMenuAnchor] =
    React.useState<HTMLElement | null>(null);

  const groups = buildGroups(
    listItems,
    sortDirection,
    groupField,
    groupDirection,
  );

  const toggleGroup = (key: string) => {
    setCollapsedGroups((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  React.useEffect(() => {
    setCurrentPath(folderPath ?? selectedPath);
  }, [folderPath, selectedPath, setCurrentPath]);

  React.useEffect(() => {
    if (!currentPath) {
      setListItems([]);
      setListError("");
      setLoadingList(false);
      return;
    }

    let cancelled = false;
    const loadPathContents = async () => {
      setListItems([]);
      setListError("");
      setLoadingList(true);
      const trimmedPath = normalizePath(currentPath);

      try {
        const token = accessToken;
        const response = await request(
          `/api/list/${encodeURIComponent(trimmedPath)}`,
          {
            headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          },
        );

        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(errorText || "Failed to load list content");
        }

        const data = await response.json();
        if (!cancelled) {
          setListItems(data?.files || (Array.isArray(data) ? data : []));
        }
      } catch (error) {
        if (!cancelled) {
          setListError(
            error instanceof Error
              ? error.message
              : "Failed to load list content",
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingList(false);
        }
      }
    };

    void loadPathContents();

    return () => {
      cancelled = true;
    };
  }, [accessToken, currentPath, request]);

  const navigateToFolder = (targetPath: string) => {
    const normalizedTarget = normalizePath(targetPath);
    const query = new URLSearchParams(searchParams.toString());
    if (normalizedTarget === normalizePath(selectedPath)) {
      query.delete("folder");
    } else {
      query.set("folder", normalizedTarget);
    }
    const queryString = query.toString();
    router.push(queryString ? `${pathname}?${queryString}` : pathname);
  };

  const enterFolder = (name: string) => {
    if (
      !allowedSubpath ||
      !name ||
      name === "." ||
      name === ".." ||
      /[\\/]/.test(name)
    ) {
      return;
    }
    navigateToFolder(`${normalizePath(currentPath)}/${name}`);
  };

  const openPdf = (name: string) => {
    const filePath = normalizePath(`${normalizePath(currentPath)}/${name}`);
    window.open(
      `/admin/pdf-viewer?file=${encodeURIComponent(filePath)}`,
      "_blank",
      "noopener,noreferrer",
    );
  };

  const goUp = () => {
    if (normalizePath(currentPath) === normalizePath(selectedPath)) {
      return;
    }
    navigateToFolder(getParentPath(currentPath));
  };

  return (
    <>
      <CssBaseline />
      <Sidebar
        onAddPathClickOpen={() => setOpenAddPathDialog(true)}
        onPathAccessChange={setAllowedSubpath}
        index={selectedPath || "Landing Page"}
      />
      <Box
        component="main"
        sx={{
          display: "flex",
          flexDirection: "column",
          flexGrow: 1,
          p: 3,
          pt: {
            xs: `${APPBAR_HEIGHT.xs + 24}px`,
            sm: `${APPBAR_HEIGHT.sm + 24}px`,
          },
          ml: { sm: `${drawerWidth}px` },
          width: { sm: `calc(100% - ${drawerWidth}px)` },
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 2 }}>
          {normalizePath(currentPath) !== normalizePath(selectedPath) && (
            <Button
              onClick={goUp}
              startIcon={<ArrowUpwardIcon />}
              aria-label="Go to parent folder"
            >
              Up
            </Button>
          )}
          <Typography variant="h5" component="h1" sx={{ mb: 0 }}>
            {selectedPath
              ? `Contents for ${currentPath}`
              : "Select a path to view its contents"}
          </Typography>
        </Box>

        {selectedPath && (
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 2 }}>
            <Button
              size="small"
              variant="outlined"
              color="inherit"
              startIcon={<SortIcon />}
              endIcon={<DirectionIcon direction={sortDirection} />}
              onClick={(event) => setSortMenuAnchor(event.currentTarget)}
              aria-haspopup="menu"
              aria-expanded={Boolean(sortMenuAnchor)}
            >
              Sort by: Name
            </Button>
            <Menu
              anchorEl={sortMenuAnchor}
              open={Boolean(sortMenuAnchor)}
              onClose={() => setSortMenuAnchor(null)}
            >
              <ListSubheader>Sort by</ListSubheader>
              <MenuItem dense selected>
                <ListItemText inset>Name</ListItemText>
                <CheckIcon fontSize="small" sx={{ ml: 2 }} />
              </MenuItem>
              <Divider />
              <DirectionMenuItems
                value={sortDirection}
                onChange={(direction) => {
                  updateViewOptions({ sortDirection: direction });
                  setSortMenuAnchor(null);
                }}
              />
            </Menu>

            <Button
              size="small"
              variant="outlined"
              color="inherit"
              startIcon={<ViewAgendaOutlinedIcon />}
              endIcon={
                groupField !== "none" ? (
                  <DirectionIcon direction={groupDirection} />
                ) : undefined
              }
              onClick={(event) => setGroupMenuAnchor(event.currentTarget)}
              aria-haspopup="menu"
              aria-expanded={Boolean(groupMenuAnchor)}
            >
              Group by: {GROUP_FIELD_LABELS[groupField]}
            </Button>
            <Menu
              anchorEl={groupMenuAnchor}
              open={Boolean(groupMenuAnchor)}
              onClose={() => setGroupMenuAnchor(null)}
            >
              <ListSubheader>Group by</ListSubheader>
              {(["none", "name", "type"] as const).map((field) => (
                <MenuItem
                  key={field}
                  dense
                  selected={groupField === field}
                  onClick={() => {
                    updateViewOptions({ groupField: field });
                    setGroupMenuAnchor(null);
                  }}
                >
                  <ListItemText inset>{GROUP_FIELD_LABELS[field]}</ListItemText>
                  {groupField === field && (
                    <CheckIcon fontSize="small" sx={{ ml: 2 }} />
                  )}
                </MenuItem>
              ))}
              <Divider />
              <DirectionMenuItems
                value={groupDirection}
                disabled={groupField === "none"}
                onChange={(direction) => {
                  updateViewOptions({ groupDirection: direction });
                  setGroupMenuAnchor(null);
                }}
              />
            </Menu>
          </Box>
        )}

        {loadingList ? (
          <Typography>Loading contents...</Typography>
        ) : listError ? (
          <Typography color="error">{listError}</Typography>
        ) : listItems.length > 0 ? (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {groups.map((group) => {
              const collapseKey = `${groupField}:${group.key}`;
              const collapsed =
                groupField !== "none" && collapsedGroups.has(collapseKey);
              return (
                <Box key={collapseKey}>
                  {groupField !== "none" && (
                    <GroupHeader
                      label={group.label}
                      count={group.entries.length}
                      collapsed={collapsed}
                      onToggle={() => toggleGroup(collapseKey)}
                    />
                  )}
                  <Collapse in={!collapsed} unmountOnExit>
                    <Box
                      sx={{
                        display: "grid",
                        gridTemplateColumns:
                          "repeat(auto-fill, minmax(180px, 1fr))",
                        gap: 2,
                      }}
                    >
                      {group.entries.map(({ name, folder }) => {
                        const pdfFile = !folder && /\.pdf$/i.test(name);
                        const Icon = folder
                          ? FolderOutlinedIcon
                          : DescriptionOutlinedIcon;

                        return (
                          <Card
                            key={name}
                            variant="outlined"
                            sx={{ minWidth: 0 }}
                          >
                            <CardActionArea
                              sx={{ height: "100%" }}
                              disabled={
                                (!folder && !pdfFile) || !allowedSubpath
                              }
                              onClick={() =>
                                folder ? enterFolder(name) : openPdf(name)
                              }
                            >
                              <CardContent
                                sx={{
                                  display: "flex",
                                  flexDirection: "column",
                                  gap: 1.5,
                                }}
                              >
                                {pdfFile ? (
                                  <PdfCover
                                    filePath={`${normalizePath(currentPath)}/${name}`}
                                    name={name}
                                  />
                                ) : (
                                  <Box
                                    sx={{
                                      width: "100%",
                                      height: THUMB_HEIGHT,
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      bgcolor: "action.hover",
                                    }}
                                  >
                                    <Icon
                                      color={folder ? "warning" : "action"}
                                      sx={{ fontSize: 42 }}
                                    />
                                  </Box>
                                )}
                                <Typography
                                  variant="body2"
                                  title={name}
                                  sx={{
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  {name}
                                </Typography>
                              </CardContent>
                            </CardActionArea>
                          </Card>
                        );
                      })}
                    </Box>
                  </Collapse>
                </Box>
              );
            })}
          </Box>
        ) : (
          <Typography>
            {selectedPath ? "No contents found." : "No contents loaded yet."}
          </Typography>
        )}

        <AddPathDialog
          open={openAddPathDialog}
          onClose={() => setOpenAddPathDialog(false)}
        />
      </Box>
    </>
  );
}
