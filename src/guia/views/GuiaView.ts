import type { GuiaService } from '../guia_service';
import type {
  GroupDayPlan,
  GroupTrip,
  GuiaBridgeClientMessage,
  GuiaBridgeHostMessage,
  GuiaRawItinerary,
} from '../types';
import { calculateTripDurationDays } from '../generator';
import type { Group, GroupService } from '../../admin';
import type { UserProfile } from '../../auth/types';
import { renderFloatingTabBar, type FloatingTabId } from '../../ui/components/FloatingTabBar';

export interface GuiaViewOptions {
  guiaService?: GuiaService;
  groupService?: GroupService;
  currentUser: UserProfile;
  onNavigateTab: (tab: FloatingTabId) => void;
  onLogout?: () => Promise<void>;
  remoteUrl?: string;
  localFallbackUrl?: string;
}

const DEFAULT_GUIA_REMOTE_URL = 'https://guia.marcgime.workers.dev/';
const DEFAULT_GUIA_LOCAL_URL = '/guia-app/index.html';
const ACTIVE_GROUP_STORAGE_KEY = 'dondeestan_guia_active_group_id';

function escapeHtml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getStoredActiveGroupId(): string {
  try {
    return window.localStorage.getItem(ACTIVE_GROUP_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function setStoredActiveGroupId(groupId: string): void {
  try {
    if (groupId) {
      window.localStorage.setItem(ACTIVE_GROUP_STORAGE_KEY, groupId);
    }
  } catch {
    // Ignorar errores de almacenamiento
  }
}

export function toGuiaRawItinerary(trip: GroupTrip): GuiaRawItinerary {
  if (trip.raw_itinerary && typeof trip.raw_itinerary === 'object') {
    return {
      ...trip.raw_itinerary,
      id: trip.id,
    };
  }

  return {
    id: trip.id,
    destino: trip.metadatos.destino,
    alojamiento: trip.metadatos.alojamiento_ubicacion,
    llegada: trip.metadatos.fecha_llegada,
    salida: trip.metadatos.fecha_salida,
    createdAt: new Date(trip.created_at || Date.now()).toISOString(),
    metadatos_itinerario: {
      destino: trip.metadatos.destino,
      alojamiento: trip.metadatos.alojamiento_ubicacion,
      fecha_inicio: trip.metadatos.fecha_llegada,
      fecha_fin: trip.metadatos.fecha_salida,
      duracion_dias: trip.metadatos.duracion_dias,
      resumen_estilo: trip.metadatos.resumen_estilo,
      imagen_url: trip.metadatos.imagen_url,
    },
    plan_diario: trip.plan_diario,
  };
}

function sanitizeForFirestore<T>(value: T): T {
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    return value;
  }
}

export function fromGuiaRawItinerary(
  itinerary: GuiaRawItinerary,
  groupId: string,
  user: UserProfile
): Omit<GroupTrip, 'id' | 'created_at'> {
  const cleanItinerary = sanitizeForFirestore(itinerary);
  const metaObj =
    cleanItinerary.metadatos_itinerario && typeof cleanItinerary.metadatos_itinerario === 'object'
      ? (cleanItinerary.metadatos_itinerario as Record<string, unknown>)
      : {};

  const destino =
    (typeof cleanItinerary.destino === 'string' && cleanItinerary.destino) ||
    (typeof metaObj.destino === 'string' && metaObj.destino) ||
    'Destino';
  const alojamiento =
    (typeof cleanItinerary.alojamiento === 'string' && cleanItinerary.alojamiento) ||
    (typeof metaObj.alojamiento === 'string' && metaObj.alojamiento) ||
    '';
  const fechaLlegada =
    (typeof cleanItinerary.llegada === 'string' && cleanItinerary.llegada) ||
    (typeof metaObj.fecha_inicio === 'string' && metaObj.fecha_inicio) ||
    '';
  const fechaSalida =
    (typeof cleanItinerary.salida === 'string' && cleanItinerary.salida) ||
    (typeof metaObj.fecha_fin === 'string' && metaObj.fecha_fin) ||
    '';
  const planDiario = Array.isArray(cleanItinerary.plan_diario)
    ? (cleanItinerary.plan_diario as GroupDayPlan[])
    : [];

  const duracionDias =
    typeof metaObj.duracion_dias === 'number' && metaObj.duracion_dias > 0
      ? metaObj.duracion_dias
      : fechaLlegada && fechaSalida
        ? calculateTripDurationDays(fechaLlegada, fechaSalida)
        : Math.max(1, planDiario.length || 1);

  return {
    groupId,
    metadatos: {
      destino,
      alojamiento_ubicacion: alojamiento,
      fecha_llegada: fechaLlegada,
      fecha_salida: fechaSalida,
      duracion_dias: duracionDias,
      resumen_estilo:
        typeof metaObj.resumen_estilo === 'string' ? metaObj.resumen_estilo : 'Viaje de grupo',
      ...(typeof metaObj.imagen_url === 'string' ? { imagen_url: metaObj.imagen_url } : {}),
      created_by: user.uid,
      created_by_name: user.display_name || user.email || 'Familiar',
    },
    plan_diario: planDiario,
    raw_itinerary: cleanItinerary,
  };
}

export function renderGuiaView(
  container: HTMLElement,
  options: GuiaViewOptions
): () => void {
  const {
    guiaService,
    groupService,
    currentUser,
    onNavigateTab,
    remoteUrl = DEFAULT_GUIA_REMOTE_URL,
    localFallbackUrl = DEFAULT_GUIA_LOCAL_URL,
  } = options;

  let accessibleGroups: Group[] = [];
  let guiaGroups: Group[] = [];
  let activeGroupId = '';
  let currentTrips: GroupTrip[] = [];
  let groupsLoaded = !groupService;
  let currentIframeUrl = remoteUrl;
  let isUsingLocalFallback = false;
  let isIframeReady = false;
  let hasSentHostInit = false;

  let groupsUnsubscribe: (() => void) | null = null;
  let tripsUnsubscribe: (() => void) | null = null;
  let cleanupTabBar: (() => void) | null = null;
  let loadTimeout: ReturnType<typeof setTimeout> | null = null;

  const allowedOrigins = new Set<string>([window.location.origin]);
  try {
    allowedOrigins.add(new URL(remoteUrl, window.location.origin).origin);
  } catch {
    // Ignorar URL inválida
  }

  function getTargetOrigin(): string {
    if (isUsingLocalFallback) {
      return window.location.origin;
    }
    try {
      return new URL(remoteUrl, window.location.origin).origin;
    } catch {
      return window.location.origin;
    }
  }

  function postToIframe(message: GuiaBridgeHostMessage): void {
    const iframe = container.querySelector('#guia-app-iframe') as HTMLIFrameElement | null;
    if (!iframe?.contentWindow) return;
    try {
      iframe.contentWindow.postMessage(message, getTargetOrigin());
    } catch (err) {
      console.warn('[GuiaView] No se pudo enviar mensaje al iframe de GuIA:', err);
    }
  }

  function syncTripsToIframe(forceInit = false): void {
    if (!isIframeReady || !activeGroupId) return;
    const activeGroup = guiaGroups.find((g) => g.id === activeGroupId);
    const payload = {
      groupId: activeGroupId,
      groupName: activeGroup?.name || 'Grupo',
      trips: currentTrips.map(toGuiaRawItinerary),
    };

    if (forceInit || !hasSentHostInit) {
      hasSentHostInit = true;
      postToIframe({ type: 'GUIA_HOST_INIT', payload });
    } else {
      postToIframe({ type: 'GUIA_SYNC_TRIPS', payload });
    }
  }

  async function handleIframeMessage(event: MessageEvent): Promise<void> {
    if (!allowedOrigins.has(event.origin)) return;
    const iframe = container.querySelector('#guia-app-iframe') as HTMLIFrameElement | null;
    if (iframe?.contentWindow && event.source !== iframe.contentWindow) return;

    const data = event.data as GuiaBridgeClientMessage | null;
    if (!data || typeof data !== 'object' || typeof data.type !== 'string') return;

    if (data.type === 'GUIA_READY') {
      isIframeReady = true;
      hasSentHostInit = false;
      syncTripsToIframe(true);
      return;
    }

    if (!guiaService || !activeGroupId) return;

    try {
      if (data.type === 'GUIA_CREATE_TRIP' && data.payload?.itinerary) {
        const tripData = fromGuiaRawItinerary(data.payload.itinerary, activeGroupId, currentUser);
        await guiaService.createTrip(activeGroupId, tripData);
      } else if (data.type === 'GUIA_UPDATE_TRIP' && data.payload?.tripId && data.payload?.itinerary) {
        const tripData = fromGuiaRawItinerary(data.payload.itinerary, activeGroupId, currentUser);
        await guiaService.updateTrip(activeGroupId, data.payload.tripId, tripData);
      } else if (data.type === 'GUIA_DELETE_TRIP' && data.payload?.tripId) {
        await guiaService.deleteTrip(activeGroupId, data.payload.tripId);
      }
    } catch (err) {
      console.error('[GuiaView] Error procesando operación de GuIA en Firestore:', err);
    }
  }

  function renderGroupSelector(): void {
    const slot = container.querySelector('#guia-group-selector-slot') as HTMLElement | null;
    if (!slot) return;

    if (guiaGroups.length < 2) {
      slot.classList.add('hidden');
      slot.innerHTML = '';
      return;
    }

    slot.classList.remove('hidden');
    slot.innerHTML = `
      <div class="w-full px-3 py-2 bg-surface-elevated border-b border-border-subtle flex items-center gap-2 overflow-x-auto no-scrollbar">
        <span class="text-[11px] font-semibold uppercase tracking-[0.04em] text-text-secondary shrink-0">
          Grupo:
        </span>
        <div class="flex items-center gap-1.5" role="tablist" aria-label="Selector de grupo de viajes">
          ${guiaGroups
            .map((g) => {
              const isActive = g.id === activeGroupId;
              return `
                <button
                  type="button"
                  role="tab"
                  aria-selected="${isActive ? 'true' : 'false'}"
                  data-guia-group-id="${escapeHtml(g.id)}"
                  class="px-3 py-1 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-brand-primary text-brand-on-primary'
                      : 'bg-surface-canvas text-text-secondary border border-border-subtle'
                  }"
                >
                  ${escapeHtml(g.name)}
                </button>
              `;
            })
            .join('')}
        </div>
      </div>
    `;

    slot.querySelectorAll<HTMLButtonElement>('[data-guia-group-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextGroupId = btn.dataset.guiaGroupId || '';
        if (!nextGroupId || nextGroupId === activeGroupId) return;
        activeGroupId = nextGroupId;
        setStoredActiveGroupId(activeGroupId);
        renderGroupSelector();
        subscribeToActiveGroupTrips();
      });
    });
  }

  function subscribeToActiveGroupTrips(): void {
    if (tripsUnsubscribe) {
      tripsUnsubscribe();
      tripsUnsubscribe = null;
    }

    if (!guiaService || !activeGroupId) {
      currentTrips = [];
      syncTripsToIframe();
      return;
    }

    tripsUnsubscribe = guiaService.subscribeToGroupTrips(
      activeGroupId,
      (trips) => {
        currentTrips = trips;
        syncTripsToIframe();
      },
      (err) => {
        console.error(`[GuiaView] Error escuchando viajes del grupo ${activeGroupId}:`, err);
      }
    );
  }

  function renderViewRoot(): void {
    container.innerHTML = `
      <div id="guia-view-root" class="relative h-full w-full flex flex-col bg-surface-canvas text-text-primary overflow-hidden safe-header-top">
        <!-- Selector condicional de grupo (visible solo cuando el usuario tiene >= 2 grupos con GuIA) -->
        <div id="guia-group-selector-slot" class="hidden shrink-0 z-20"></div>

        <!-- Contenedor del Iframe Embebido a pantalla completa -->
        <main class="relative flex-1 w-full h-full overflow-hidden bg-surface-canvas">
          <!-- Spinner de Carga -->
          <div
            id="guia-loading-overlay"
            class="absolute inset-0 flex flex-col items-center justify-center bg-surface-canvas/90 backdrop-blur-xs z-10 transition-opacity duration-300"
          >
            <div class="w-10 h-10 rounded-full border-3 border-brand-primary border-t-transparent animate-spin mb-3"></div>
            <p class="text-xs font-bold text-text-primary">Iniciando aplicación GuIA...</p>
            <p class="text-[0.7rem] text-text-secondary mt-1">Planificador inteligente de viajes</p>
          </div>

          <!-- Iframe embebido con GuIA real -->
          <iframe
            id="guia-app-iframe"
            src="${escapeHtml(currentIframeUrl)}"
            title="GuIA Travel Application"
            class="w-full h-full border-0 pb-16"
            allow="geolocation; camera; microphone; clipboard-write; display-capture"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads"
            loading="eager"
          ></iframe>
        </main>

        <!-- Dock Flotante Inferior -->
        <div id="guia-dock-slot"></div>
      </div>
    `;

    renderGroupSelector();
    renderTabBar();
    bindIframeEvents();
  }

  function bindIframeEvents(): void {
    const iframe = container.querySelector('#guia-app-iframe') as HTMLIFrameElement | null;
    const loadingOverlay = container.querySelector('#guia-loading-overlay') as HTMLElement | null;

    if (!iframe) return;

    if (loadTimeout) {
      clearTimeout(loadTimeout);
    }

    loadTimeout = setTimeout(() => {
      // Si tras 8 segundos la URL remota no ha cargado, conmutamos automáticamente al fallback local
      if (!isUsingLocalFallback) {
        console.warn('[GuiaView] Tiempo de espera agotado para la URL remota. Conmutando al bundle local...');
        switchToLocalFallback();
      }
    }, 8000);

    iframe.addEventListener('load', () => {
      if (loadTimeout) {
        clearTimeout(loadTimeout);
        loadTimeout = null;
      }
      if (loadingOverlay) {
        loadingOverlay.style.opacity = '0';
        setTimeout(() => {
          loadingOverlay.style.display = 'none';
        }, 300);
      }
    });

    iframe.addEventListener('error', () => {
      if (!isUsingLocalFallback) {
        console.warn('[GuiaView] Error cargando URL remota. Conmutando al bundle local...');
        switchToLocalFallback();
      }
    });

    function switchToLocalFallback(): void {
      isUsingLocalFallback = true;
      isIframeReady = false;
      hasSentHostInit = false;
      currentIframeUrl = localFallbackUrl;
      if (iframe) {
        iframe.src = localFallbackUrl;
      }
    }
  }

  function renderTabBar(): void {
    const dockSlot = container.querySelector('#guia-dock-slot') as HTMLElement | null;
    if (!dockSlot) return;

    if (cleanupTabBar) {
      cleanupTabBar();
      cleanupTabBar = null;
    }

    // Acceso único a GuIA si al menos uno de los grupos accesibles del usuario tiene GuIA habilitado
    if (groupsLoaded) {
      if (groupService && guiaGroups.length === 0) {
        onNavigateTab('map');
        return;
      }
    }

    cleanupTabBar = renderFloatingTabBar(dockSlot, {
      activeTab: 'guia',
      showGuiaTab: true,
      onNavigateTab,
      onActiveTabClick: () => {
        const iframe = container.querySelector('#guia-app-iframe') as HTMLIFrameElement | null;
        try {
          iframe?.contentWindow?.scrollTo({ top: 0, behavior: 'smooth' });
        } catch {
          // Ignorar si el iframe tiene origen cruzado
        }
      },
    });
  }

  function subscribeToGroups(): void {
    if (!groupService) {
      groupsLoaded = true;
      renderViewRoot();
      return;
    }

    groupsUnsubscribe = groupService.subscribeToGroups((groups: Group[]) => {
      accessibleGroups = groupService.getUserGroups(currentUser, groups);
      guiaGroups = accessibleGroups.filter((g) => Boolean(g.guia_enabled));
      groupsLoaded = true;

      if (guiaGroups.length === 0) {
        if (tripsUnsubscribe) {
          tripsUnsubscribe();
          tripsUnsubscribe = null;
        }
        activeGroupId = '';
        renderTabBar();
        return;
      }

      const storedId = getStoredActiveGroupId();
      const stillValid = guiaGroups.some((g) => g.id === activeGroupId);
      const nextGroupId = stillValid
        ? activeGroupId
        : guiaGroups.some((g) => g.id === storedId)
          ? storedId
          : guiaGroups[0].id;

      const groupChanged = nextGroupId !== activeGroupId;
      activeGroupId = nextGroupId;
      setStoredActiveGroupId(activeGroupId);

      renderGroupSelector();
      renderTabBar();

      if (groupChanged) {
        subscribeToActiveGroupTrips();
      }
    });
  }

  window.addEventListener('message', handleIframeMessage);

  // Inicializar vista y subscripciones
  renderViewRoot();
  subscribeToGroups();

  return () => {
    window.removeEventListener('message', handleIframeMessage);
    if (loadTimeout) {
      clearTimeout(loadTimeout);
      loadTimeout = null;
    }
    if (tripsUnsubscribe) {
      tripsUnsubscribe();
      tripsUnsubscribe = null;
    }
    if (groupsUnsubscribe) {
      groupsUnsubscribe();
      groupsUnsubscribe = null;
    }
    if (cleanupTabBar) {
      cleanupTabBar();
      cleanupTabBar = null;
    }
  };
}
