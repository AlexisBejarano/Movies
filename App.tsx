import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  SafeAreaView,
  StyleSheet,
  Text,
  View,
  FlatList,
  Image,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Modal,
  Dimensions,
  ScrollView,
  StatusBar,
  Platform,
  Linking,
  Alert,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';

const { width, height } = Dimensions.get('window');
const API_BASE = 'https://la.movie/wp-api/v1';

interface MediaItem {
  _id: number;
  title: string;
  overview: string;
  slug: string;
  images: {
    poster: string;
    backdrop: string;
    logo: string;
  };
  rating: string;
  type: 'movies' | 'animes' | 'tvshows';
  release_date: string;
  runtime: string;
  certification: string;
  trailer?: string;
}

interface Episode {
  _id: number;
  title: string;
  overview: string;
  episode_number: number;
  season_number: number;
  still_path: string;
  runtime: string;
}

interface Player {
  url: string;
  server: string;
  lang: string;
  quality: string;
}

interface Download {
  url: string;
  server: string;
  lang: string;
  quality: string;
}

interface WatchHistory {
  id: string;
  mediaId: number;
  mediaTitle: string;
  mediaType: string;
  poster: string;
  episodeId?: number;
  episodeNumber?: number;
  seasonNumber?: number;
  episodeTitle?: string;
  timestamp: number;
  lastWatched: string;
}

const App = () => {
  const [activeTab, setActiveTab] = useState<'home' | 'movies' | 'animes' | 'tvshows'>('home');
  const [mediaList, setMediaList] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [searchInputValue, setSearchInputValue] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<MediaItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedMedia, setSelectedMedia] = useState<MediaItem | null>(null);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [players, setPlayers] = useState<Player[]>([]);
  const [downloads, setDownloads] = useState<Download[]>([]);
  const [showPlayer, setShowPlayer] = useState(false);
  const [selectedPlayerUrl, setSelectedPlayerUrl] = useState('');
  const [selectedSeason, setSelectedSeason] = useState('1');
  const [seasons, setSeasons] = useState<string[]>([]);
  const [loadingEpisodes, setLoadingEpisodes] = useState(false);
  const [loadingServers, setLoadingServers] = useState(false);
  const [watchHistory, setWatchHistory] = useState<WatchHistory[]>([]);
  const [continueWatching, setContinueWatching] = useState<WatchHistory[]>([]);
  const [lastWatchedEpisode, setLastWatchedEpisode] = useState<{season: number, episode: number} | null>(null);
  const [currentPlayingEpisode, setCurrentPlayingEpisode] = useState<Episode | null>(null);
  const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null);
  const searchInputRef = useRef<TextInput>(null);

  // Load watch history from storage
  useEffect(() => {
    loadWatchHistory();
  }, []);

  // Update continue watching list
  useEffect(() => {
    // Get unique media items for continue watching (last 10)
    const uniqueMedia = new Map();
    watchHistory.forEach(item => {
      const key = `${item.mediaId}-${item.mediaType}`;
      if (!uniqueMedia.has(key) || uniqueMedia.get(key).timestamp < item.timestamp) {
        uniqueMedia.set(key, item);
      }
    });
    const sorted = Array.from(uniqueMedia.values()).sort((a, b) => b.timestamp - a.timestamp);
    setContinueWatching(sorted.slice(0, 10));
  }, [watchHistory]);

  const loadWatchHistory = async () => {
    try {
      const history = await AsyncStorage.getItem('watchHistory');
      if (history) {
        const parsed = JSON.parse(history);
        setWatchHistory(parsed);
      }
    } catch (error) {
      console.error('Error loading watch history:', error);
    }
  };

  const saveWatchHistory = async (historyItem: WatchHistory) => {
    try {
      const updatedHistory = [historyItem, ...watchHistory.filter(item => 
        !(item.mediaId === historyItem.mediaId && 
          item.episodeId === historyItem.episodeId &&
          item.mediaType === historyItem.mediaType)
      )].slice(0, 50);
      
      setWatchHistory(updatedHistory);
      await AsyncStorage.setItem('watchHistory', JSON.stringify(updatedHistory));
    } catch (error) {
      console.error('Error saving watch history:', error);
    }
  };

  // Fetch media by type with pagination
  const fetchMedia = async (type: string, page: number = 1, append: boolean = false) => {
    if (page === 1) setLoading(true);
    else setLoadingMore(true);
    
    try {
      const response = await fetch(
        `${API_BASE}/listing/${type}?page=${page}&orderBy=latest&order=desc&postType=${type}&postsPerPage=12`
      );
      const json = await response.json();
      if (json.data && json.data.posts) {
        if (append) {
          setMediaList(prev => [...prev, ...json.data.posts]);
        } else {
          setMediaList(json.data.posts);
        }
        setHasMore(json.data.posts.length === 12);
        setCurrentPage(page);
      } else {
        setHasMore(false);
      }
    } catch (error) {
      console.error('Error fetching media:', error);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  // Load more when scrolling
  const loadMore = () => {
    if (!loadingMore && hasMore && !isSearching && activeTab !== 'home') {
      fetchMedia(activeTab, currentPage + 1, true);
    }
  };

  // Search - Works from any tab (AHORA TAMBIÉN DESDE HOME)
  const performSearch = async () => {
    const query = searchInputValue.trim();
    if (!query) {
      Alert.alert('Error', 'Por favor ingresa un término de búsqueda');
      return;
    }
    
    if (query.length < 3) {
      Alert.alert('Error', 'La búsqueda debe tener al menos 3 caracteres');
      return;
    }
    
    setSearching(true);
    setIsSearching(true);
    
    try {
      const response = await fetch(
        `${API_BASE}/search?postType=any&q=${encodeURIComponent(query)}&postsPerPage=20`
      );
      const json = await response.json();
      
      if (json.error) {
        Alert.alert('Error', json.message || 'Error en la búsqueda');
        setSearchResults([]);
      } else if (json.data && json.data.posts) {
        setSearchResults(json.data.posts);
      } else {
        setSearchResults([]);
      }
    } catch (error) {
      console.error('Error searching:', error);
      Alert.alert('Error', 'Error al realizar la búsqueda');
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  // Clear search
  const clearSearch = () => {
    setSearchInputValue('');
    setSearchResults([]);
    setIsSearching(false);
    searchInputRef.current?.blur();
  };

  // Fetch episodes for TV show or anime
  const fetchEpisodes = async (id: number, season: string, mediaItem?: MediaItem, highlightEpisode?: number) => {
    setLoadingEpisodes(true);
    try {
      const response = await fetch(
        `${API_BASE}/single/episodes/list?_id=${id}&season=${season}&page=1&postsPerPage=50`
      );
      const json = await response.json();
      
      if (json.data) {
        if (json.data.seasons && Array.isArray(json.data.seasons)) {
          setSeasons(json.data.seasons);
        } else {
          const uniqueSeasons = new Set<string>();
          if (json.data.posts && Array.isArray(json.data.posts)) {
            json.data.posts.forEach((ep: Episode) => {
              if (ep.season_number) {
                uniqueSeasons.add(ep.season_number.toString());
              }
            });
          }
          const seasonsArray = Array.from(uniqueSeasons).sort();
          setSeasons(seasonsArray.length > 0 ? seasonsArray : ['1']);
        }
        
        setEpisodes(json.data.posts || []);
        setShowDetailsModal(true);
      } else {
        Alert.alert('Error', 'No se pudieron cargar los episodios');
      }
    } catch (error) {
      console.error('Error fetching episodes:', error);
      Alert.alert('Error', 'Error al cargar los episodios');
    } finally {
      setLoadingEpisodes(false);
    }
  };

  // Fetch players for movie (to show in details modal)
  const fetchMovieServers = async (id: number, mediaItem?: MediaItem) => {
    setLoadingServers(true);
    try {
      const response = await fetch(`${API_BASE}/player?postId=${id}&demo=0`);
      const json = await response.json();
      if (json.data) {
        setPlayers(json.data.embeds || []);
        setDownloads(json.data.downloads || []);
      }
    } catch (error) {
      console.error('Error fetching movie servers:', error);
      Alert.alert('Error', 'Error al cargar los servidores');
    } finally {
      setLoadingServers(false);
    }
  };

  // Fetch players for episode (to show in player modal)
  const fetchEpisodeServers = async (episodeId: number, mediaItem: MediaItem, episode: Episode) => {
    setLoadingServers(true);
    try {
      const response = await fetch(`${API_BASE}/player?postId=${episodeId}&demo=0`);
      const json = await response.json();
      if (json.data) {
        setPlayers(json.data.embeds || []);
        setDownloads(json.data.downloads || []);
        setSelectedEpisode(episode);
        setCurrentPlayingEpisode(episode);
        setShowPlayer(true); // Abrir el modal de servidores
      } else {
        Alert.alert('Error', 'No hay servidores disponibles para este episodio');
      }
    } catch (error) {
      console.error('Error fetching episode servers:', error);
      Alert.alert('Error', 'Error al cargar los servidores');
    } finally {
      setLoadingServers(false);
    }
  };

  // Play a specific server
  const handlePlayServer = (url: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedPlayerUrl(url);
    setShowPlayer(false);
    
    // Save to watch history
    if (selectedMedia && currentPlayingEpisode) {
      const historyItem: WatchHistory = {
        id: `${selectedMedia._id}-${currentPlayingEpisode._id}`,
        mediaId: selectedMedia._id,
        mediaTitle: selectedMedia.title,
        mediaType: selectedMedia.type,
        poster: selectedMedia.images.poster,
        episodeId: currentPlayingEpisode._id,
        episodeNumber: currentPlayingEpisode.episode_number,
        seasonNumber: currentPlayingEpisode.season_number,
        episodeTitle: currentPlayingEpisode.title,
        timestamp: Date.now(),
        lastWatched: new Date().toISOString(),
      };
      saveWatchHistory(historyItem);
    } else if (selectedMedia && selectedMedia.type === 'movies') {
      const historyItem: WatchHistory = {
        id: `${selectedMedia._id}-${Date.now()}`,
        mediaId: selectedMedia._id,
        mediaTitle: selectedMedia.title,
        mediaType: selectedMedia.type,
        poster: selectedMedia.images.poster,
        timestamp: Date.now(),
        lastWatched: new Date().toISOString(),
      };
      saveWatchHistory(historyItem);
    }
  };

  useEffect(() => {
    if (!isSearching && activeTab !== 'home') {
      setMediaList([]);
      setCurrentPage(1);
      setHasMore(true);
      fetchMedia(activeTab, 1, false);
    }
  }, [activeTab]);

  const handleMediaPress = async (item: MediaItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedMedia(item);
    setLastWatchedEpisode(null);
    setCurrentPlayingEpisode(null);
    setEpisodes([]);
    setSeasons([]);
    setSelectedSeason('1');
    setPlayers([]);
    setDownloads([]);
    
    // Para series y animes: cargar episodios
    if (item.type === 'tvshows' || item.type === 'animes') {
      const history = watchHistory.find(h => h.mediaId === item._id && h.episodeId);
      if (history && history.seasonNumber && history.episodeNumber) {
        setLastWatchedEpisode({
          season: history.seasonNumber,
          episode: history.episodeNumber
        });
        setSelectedSeason(history.seasonNumber.toString());
        await fetchEpisodes(item._id, history.seasonNumber.toString(), item, history.episodeNumber);
      } else {
        await fetchEpisodes(item._id, '1', item);
      }
    } 
    // Para películas: primero cargar servidores, luego abrir modal
    else if (item.type === 'movies') {
      setLoadingServers(true);
      await fetchMovieServers(item._id, item);
      setShowDetailsModal(true);
    }
  };

  // Función para reproducir servidor de película
  const handlePlayMovieServer = (url: string) => {
    handlePlayServer(url);
    setShowDetailsModal(false);
  };

  // Función para ir a los detalles de la serie/película/anime desde el reproductor
  const handleViewDetails = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setShowPlayer(false);
    
    if (selectedMedia) {
      if (selectedMedia.type === 'tvshows' || selectedMedia.type === 'animes') {
        const history = watchHistory.find(h => h.mediaId === selectedMedia._id && h.episodeId);
        if (history && history.seasonNumber && history.episodeNumber) {
          setLastWatchedEpisode({
            season: history.seasonNumber,
            episode: history.episodeNumber
          });
          setSelectedSeason(history.seasonNumber.toString());
          await fetchEpisodes(selectedMedia._id, history.seasonNumber.toString(), selectedMedia, history.episodeNumber);
        } else {
          await fetchEpisodes(selectedMedia._id, '1', selectedMedia);
        }
      } else {
        setLoadingServers(true);
        await fetchMovieServers(selectedMedia._id, selectedMedia);
        setShowDetailsModal(true);
      }
    }
  };

  // Función para continuar viendo desde el historial
  const handleContinueWatchingPress = async (historyItem: WatchHistory) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    
    try {
      // Crear objeto MediaItem con la información del historial
      const mediaItem: MediaItem = {
        _id: historyItem.mediaId,
        title: historyItem.mediaTitle,
        overview: '',
        slug: '',
        images: {
          poster: historyItem.poster,
          backdrop: '',
          logo: ''
        },
        rating: '0',
        type: historyItem.mediaType as 'movies' | 'animes' | 'tvshows',
        release_date: '',
        runtime: '0',
        certification: ''
      };
      
      setSelectedMedia(mediaItem);
      setLastWatchedEpisode(null);
      setCurrentPlayingEpisode(null);
      setEpisodes([]);
      setSeasons([]);
      setSelectedSeason('1');
      setPlayers([]);
      setDownloads([]);
      
      // Si es serie o anime, cargar episodios
      if (mediaItem.type === 'tvshows' || mediaItem.type === 'animes') {
        if (historyItem.episodeId && historyItem.seasonNumber && historyItem.episodeNumber) {
          setLastWatchedEpisode({
            season: historyItem.seasonNumber,
            episode: historyItem.episodeNumber
          });
          setSelectedSeason(historyItem.seasonNumber.toString());
          await fetchEpisodes(mediaItem._id, historyItem.seasonNumber.toString(), mediaItem, historyItem.episodeNumber);
        } else {
          await fetchEpisodes(mediaItem._id, '1', mediaItem);
        }
      } 
      // Si es película, cargar servidores y abrir modal
      else if (mediaItem.type === 'movies') {
        setLoadingServers(true);
        await fetchMovieServers(mediaItem._id, mediaItem);
        setShowDetailsModal(true);
      }
    } catch (error) {
      console.error('Error in continue watching:', error);
      Alert.alert('Error', 'No se pudo cargar el contenido');
    }
  };

  const handleEpisodePress = (episode: Episode) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setShowDetailsModal(false);
    if (selectedMedia) {
      fetchEpisodeServers(episode._id, selectedMedia, episode);
    }
  };

  const handleDownload = (url: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Alert.alert(
      'Descargar',
      '¿Abrir enlace para descargar?',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Descargar', onPress: () => Linking.openURL(url) }
      ]
    );
  };

  const clearHistory = async () => {
    Alert.alert(
      'Limpiar Historial',
      '¿Estás seguro de que quieres eliminar todo tu historial de visualización?',
      [
        { text: 'Cancelar', style: 'cancel' },
        { 
          text: 'Eliminar', 
          style: 'destructive',
          onPress: async () => {
            await AsyncStorage.removeItem('watchHistory');
            setWatchHistory([]);
            Alert.alert('Éxito', 'Historial eliminado correctamente');
          }
        }
      ]
    );
  };

  const renderMediaCard = ({ item }: { item: MediaItem }) => (
    <TouchableOpacity style={styles.mediaCard} onPress={() => handleMediaPress(item)}>
      <Image
        source={{ uri: `https://la.movie/wp-content/uploads${item.images.poster}` }}
        style={styles.posterImage}
        resizeMode="cover"
      />
      <LinearGradient
        colors={['transparent', 'rgba(0,0,0,0.9)']}
        style={styles.gradientOverlay}
      />
      <View style={styles.mediaInfo}>
        <Text style={styles.mediaTitle} numberOfLines={2}>
          {item.title}
        </Text>
        <View style={styles.ratingContainer}>
          <Text style={styles.rating}>⭐ {item.rating}</Text>
          <Text style={styles.year}>
            {item.release_date ? new Date(item.release_date).getFullYear() : 'N/A'}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );

  const renderContinueWatchingCard = ({ item }: { item: WatchHistory }) => (
    <TouchableOpacity style={styles.continueCard} onPress={() => handleContinueWatchingPress(item)}>
      <Image
        source={{ uri: `https://la.movie/wp-content/uploads${item.poster}` }}
        style={styles.continuePoster}
        resizeMode="cover"
      />
      <View style={styles.continueInfo}>
        <Text style={styles.continueTitle} numberOfLines={2}>
          {item.mediaTitle}
        </Text>
        {item.episodeNumber && (
          <Text style={styles.continueEpisode}>
            📺 Continuar en Temp {item.seasonNumber} - Ep {item.episodeNumber}
            {item.episodeTitle ? `: ${item.episodeTitle}` : ''}
          </Text>
        )}
        <Text style={styles.continueType}>{item.mediaType.toUpperCase()}</Text>
        <Text style={styles.continueDate}>
          🕐 {new Date(item.timestamp).toLocaleDateString()}
        </Text>
      </View>
      <View style={styles.continuePlayButton}>
        <Text style={styles.playIcon}>▶</Text>
      </View>
    </TouchableOpacity>
  );

  const renderSearchResult = ({ item }: { item: MediaItem }) => (
    <TouchableOpacity style={styles.searchResultItem} onPress={() => handleMediaPress(item)}>
      <Image
        source={{ uri: `https://la.movie/wp-content/uploads${item.images.poster}` }}
        style={styles.searchPoster}
      />
      <View style={styles.searchInfo}>
        <Text style={styles.searchTitle} numberOfLines={2}>
          {item.title}
        </Text>
        <Text style={styles.searchType}>{item.type.toUpperCase()}</Text>
        <Text style={styles.searchRating}>⭐ {item.rating}</Text>
      </View>
    </TouchableOpacity>
  );

  // Versión vertical de episodios
  const renderEpisodeCardVertical = ({ item, index }: { item: Episode; index: number }) => {
    const isLastWatched = lastWatchedEpisode && 
      lastWatchedEpisode.episode === item.episode_number && 
      lastWatchedEpisode.season === item.season_number;
    
    return (
      <TouchableOpacity 
        style={[styles.episodeCardVertical, isLastWatched && styles.lastWatchedEpisode]} 
        onPress={() => handleEpisodePress(item)}
      >
        <View style={[styles.episodeNumberContainer, isLastWatched && styles.lastWatchedNumberContainer]}>
          <Text style={[styles.episodeNumberText, isLastWatched && styles.lastWatchedNumberText]}>
            {item.episode_number}
          </Text>
        </View>
        <View style={styles.episodeInfoVertical}>
          <Text style={[styles.episodeTitleVertical, isLastWatched && styles.lastWatchedText]} numberOfLines={2}>
            {item.title || `Episodio ${item.episode_number}`}
          </Text>
          <View style={styles.episodeMetaRow}>
            <Text style={[styles.episodeRuntimeVertical, isLastWatched && styles.lastWatchedText]}>
              ⏱️ {item.runtime && item.runtime !== '0.0' ? `${item.runtime} min` : 'N/A'}
            </Text>
            {isLastWatched && (
              <View style={styles.lastWatchedBadge}>
                <Text style={styles.lastWatchedBadgeText}>▶ Último visto</Text>
              </View>
            )}
          </View>
        </View>
        <View style={[styles.episodePlayButton, isLastWatched && styles.lastWatchedPlayButton]}>
          <Text style={styles.playIcon}>▶</Text>
        </View>
      </TouchableOpacity>
    );
  };

  // Render para servidores de película
  const renderMovieServerCard = ({ item }: { item: Player }) => (
    <TouchableOpacity
      style={styles.movieServerCard}
      onPress={() => handlePlayMovieServer(item.url)}
    >
      <View style={styles.movieServerCardContent}>
        <Text style={styles.movieServerName}>{item.server}</Text>
        <View style={styles.movieServerBadges}>
          <Text style={styles.movieServerQuality}>{item.quality}</Text>
          <Text style={styles.movieServerLang}>{item.lang}</Text>
        </View>
      </View>
      <View style={styles.movieServerPlayButton}>
        <Text style={styles.playIcon}>▶</Text>
      </View>
    </TouchableOpacity>
  );

  const renderMovieDownloadCard = ({ item }: { item: Download }) => (
    <TouchableOpacity style={styles.movieDownloadCard} onPress={() => handleDownload(item.url)}>
      <View style={styles.movieDownloadCardContent}>
        <Text style={styles.movieDownloadQuality}>{item.quality}</Text>
        <Text style={styles.movieDownloadLang}>{item.lang}</Text>
        <Text style={styles.movieDownloadServer}>{item.server}</Text>
      </View>
      <View style={styles.movieDownloadButton}>
        <Text style={styles.downloadIcon}>⬇️</Text>
      </View>
    </TouchableOpacity>
  );

  // Render para servidores de episodios
  const renderEpisodeServerCard = ({ item }: { item: Player }) => (
    <TouchableOpacity
      style={styles.movieServerCard}
      onPress={() => handlePlayServer(item.url)}
    >
      <View style={styles.movieServerCardContent}>
        <Text style={styles.movieServerName}>{item.server}</Text>
        <View style={styles.movieServerBadges}>
          <Text style={styles.movieServerQuality}>{item.quality}</Text>
          <Text style={styles.movieServerLang}>{item.lang}</Text>
        </View>
      </View>
      <View style={styles.movieServerPlayButton}>
        <Text style={styles.playIcon}>▶</Text>
      </View>
    </TouchableOpacity>
  );

  const renderEpisodeDownloadCard = ({ item }: { item: Download }) => (
    <TouchableOpacity style={styles.movieDownloadCard} onPress={() => handleDownload(item.url)}>
      <View style={styles.movieDownloadCardContent}>
        <Text style={styles.movieDownloadQuality}>{item.quality}</Text>
        <Text style={styles.movieDownloadLang}>{item.lang}</Text>
        <Text style={styles.movieDownloadServer}>{item.server}</Text>
      </View>
      <View style={styles.movieDownloadButton}>
        <Text style={styles.downloadIcon}>⬇️</Text>
      </View>
    </TouchableOpacity>
  );

  // Home Screen Component
  const HomeScreen = () => (
    <ScrollView style={styles.homeContainer} showsVerticalScrollIndicator={false}>
      {continueWatching.length > 0 && (
        <View style={styles.sectionContainer}>
          <View style={styles.sectionHeader}>
            <Text style={styles.homeSectionTitle}>📺 Continuar Viendo</Text>
            <TouchableOpacity onPress={clearHistory}>
              <Text style={styles.clearHistoryText}>Limpiar Historial</Text>
            </TouchableOpacity>
          </View>
          {continueWatching.map((item) => (
            <React.Fragment key={item.id}>
              {renderContinueWatchingCard({ item })}
            </React.Fragment>
          ))}
        </View>
      )}
      
      {continueWatching.length === 0 && (
        <View style={styles.emptyHistoryContainer}>
          <Text style={styles.emptyHistoryIcon}>🎬</Text>
          <Text style={styles.emptyHistoryTitle}>No hay historial de visualización</Text>
          <Text style={styles.emptyHistoryText}>
            Comienza a ver películas o episodios de series y aparecerán aquí
          </Text>
        </View>
      )}
    </ScrollView>
  );

  // Details Modal Component (para series, animes y películas)
  const DetailsModal = () => {
    const isMovie = selectedMedia?.type === 'movies';
    const isSeries = selectedMedia?.type === 'tvshows' || selectedMedia?.type === 'animes';
    
    return (
      <Modal visible={showDetailsModal} animationType="slide" onRequestClose={() => setShowDetailsModal(false)}>
        <View style={styles.fullScreenModal}>
          <StatusBar barStyle="light-content" />
          
          {/* Mostrar loading SOLO si está cargando episodios O cargando servidores de película */}
          {(loadingEpisodes || (isMovie && loadingServers)) ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color="#e50914" />
              <Text style={styles.loadingText}>
                {isMovie ? 'Cargando servidores...' : 'Cargando episodios...'}
              </Text>
            </View>
          ) : (
            <ScrollView style={styles.episodesScrollView} showsVerticalScrollIndicator={true}>
              <View style={styles.episodesMainContainer}>
                {/* Header con información de la serie/película */}
                <View style={styles.headerContainer}>
                  <View style={styles.posterContainer}>
                    <Image
                      source={{ uri: `https://la.movie/wp-content/uploads${selectedMedia?.images.poster}` }}
                      style={styles.smallPoster}
                      resizeMode="cover"
                    />
                  </View>
                  <View style={styles.infoHeader}>
                    <Text style={styles.serieTitle} numberOfLines={2}>
                      {selectedMedia?.title}
                    </Text>
                    <View style={styles.ratingRow}>
                      <Text style={styles.ratingText}>⭐ {selectedMedia?.rating}</Text>
                      <Text style={styles.yearText}>
                        {selectedMedia?.release_date ? new Date(selectedMedia.release_date).getFullYear() : 'N/A'}
                      </Text>
                      <Text style={styles.certificationText}>{selectedMedia?.certification || 'N/A'}</Text>
                    </View>
                    <Text style={styles.descriptionText} numberOfLines={3}>
                      {selectedMedia?.overview || 'No hay descripción disponible.'}
                    </Text>
                    {isSeries && lastWatchedEpisode && (
                      <View style={styles.resumeInfo}>
                        <Text style={styles.resumeInfoText}>
                          📍 Continuar desde Temp {lastWatchedEpisode.season} - Ep {lastWatchedEpisode.episode}
                        </Text>
                      </View>
                    )}
                  </View>
                  <TouchableOpacity 
                    style={styles.closeButtonEpisode}
                    onPress={() => setShowDetailsModal(false)}
                  >
                    <Text style={styles.closeButtonText}>✕</Text>
                  </TouchableOpacity>
                </View>

                {/* Para películas: mostrar servidores y descargas directamente */}
                {isMovie && (
                  <>
                    {/* Servidores de reproducción */}
                    <View style={styles.movieServersSection}>
                      <Text style={styles.modalSectionTitle}>🎥 Servidores de Reproducción</Text>
                      {players.length > 0 ? (
                        players.map((item, index) => (
                          <React.Fragment key={index}>
                            {renderMovieServerCard({ item })}
                          </React.Fragment>
                        ))
                      ) : (
                        <View style={styles.emptyServersContainer}>
                          <Text style={styles.emptyServersText}>No hay servidores disponibles</Text>
                        </View>
                      )}
                    </View>

                    {/* Descargas */}
                    {downloads.length > 0 && (
                      <View style={styles.movieDownloadsSection}>
                        <Text style={styles.modalSectionTitle}>⬇️ Descargas</Text>
                        {downloads.map((item, index) => (
                          <React.Fragment key={index}>
                            {renderMovieDownloadCard({ item })}
                          </React.Fragment>
                        ))}
                      </View>
                    )}
                  </>
                )}

                {/* Para series: mostrar selector de temporadas y lista de episodios */}
                {isSeries && seasons.length > 0 && (
                  <View style={styles.seasonsContainer}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.seasonsScroll}>
                      {seasons.map((season) => (
                        <TouchableOpacity
                          key={season}
                          style={[styles.seasonButton, selectedSeason === season && styles.activeSeasonButton]}
                          onPress={() => {
                            setSelectedSeason(season);
                            fetchEpisodes(selectedMedia!._id, season, selectedMedia!);
                          }}
                        >
                          <Text style={[styles.seasonButtonText, selectedSeason === season && styles.activeSeasonText]}>
                            Temporada {season}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                )}

                {/* Para series: lista de episodios */}
                {isSeries && (
                  <View style={styles.episodesListContainer}>
                    <Text style={styles.episodesSectionTitle}>
                      📋 Episodios ({episodes.length})
                    </Text>
                    {episodes.length > 0 ? (
                      <FlatList
                        data={episodes}
                        renderItem={renderEpisodeCardVertical}
                        keyExtractor={(item, index) => `${item._id}-${index}`}
                        scrollEnabled={false}
                        showsVerticalScrollIndicator={false}
                      />
                    ) : !loadingEpisodes && (
                      <View style={styles.emptyEpisodesContainer}>
                        <Text style={styles.emptyEpisodesText}>No hay episodios disponibles para esta temporada</Text>
                      </View>
                    )}
                  </View>
                )}
              </View>
            </ScrollView>
          )}
        </View>
      </Modal>
    );
  };

  return (
    <View style={styles.container}>
      <ExpoStatusBar style="light" />
      <StatusBar barStyle="light-content" />
      {/* Left side menu and right side catalog */}
      <View style={styles.mainLayout}>
        {/* Left Menu */}
        <View style={styles.leftMenu}>
          <View style={styles.searchSection}>
            <TextInput
              ref={searchInputRef}
              style={styles.searchInput}
              placeholder="Buscar (mínimo 3 caracteres)..."
              placeholderTextColor="#888"
              value={searchInputValue}
              onChangeText={setSearchInputValue}
              onSubmitEditing={performSearch}
              returnKeyType="search"
            />
            <TouchableOpacity style={styles.searchButton} onPress={performSearch}>
              <Text style={styles.searchButtonText}>🔍</Text>
            </TouchableOpacity>
            {isSearching && (
              <TouchableOpacity style={styles.clearButton} onPress={clearSearch}>
                <Text style={styles.clearButtonText}>✕</Text>
              </TouchableOpacity>
            )}
          </View>
          
          <View style={styles.menuItems}>
            <TouchableOpacity
              style={[styles.menuItem, activeTab === 'home' && styles.activeMenuItem]}
              onPress={() => {
                setActiveTab('home');
                clearSearch();
              }}
            >
              <Text style={[styles.menuItemText, activeTab === 'home' && styles.activeMenuItemText]}>
                🏠 Home
              </Text>
            </TouchableOpacity>
            
            {(['movies', 'animes', 'tvshows'] as const).map((tab) => (
              <TouchableOpacity
                key={tab}
                style={[styles.menuItem, activeTab === tab && styles.activeMenuItem]}
                onPress={() => {
                  setActiveTab(tab);
                  clearSearch();
                }}
              >
                <Text style={[styles.menuItemText, activeTab === tab && styles.activeMenuItemText]}>
                  {tab === 'movies' ? '🎬 Películas' : tab === 'animes' ? '🇯🇵 Animes' : '📺 Series'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          
          {isSearching && searchResults.length > 0 && (
            <View style={styles.searchInfoContainer}>
              <Text style={styles.searchInfoText}>
                Resultados para: "{searchInputValue}"
              </Text>
              <Text style={styles.searchResultCount}>
                {searchResults.length} encontrados
              </Text>
            </View>
          )}
        </View>

        {/* Right Content */}
        <View style={styles.rightCatalog}>
          {isSearching ? (
            <FlatList
              key="search-list"
              data={searchResults}
              renderItem={renderSearchResult}
              keyExtractor={(item) => `search-${item._id}`}
              contentContainerStyle={styles.catalogList}
              showsVerticalScrollIndicator={false}
              ListFooterComponent={
                searching ? <ActivityIndicator size="large" color="#e50914" style={styles.loader} /> : null
              }
              ListEmptyComponent={
                !searching && searchResults.length === 0 && isSearching ? (
                  <View style={styles.emptyCatalog}>
                    <Text style={styles.emptyText}>
                      No se encontraron resultados para "{searchInputValue}"
                    </Text>
                  </View>
                ) : null
              }
            />
          ) : activeTab === 'home' ? (
            <HomeScreen />
          ) : (
            <FlatList
              key={`catalog-${activeTab}`}
              data={mediaList}
              renderItem={renderMediaCard}
              keyExtractor={(item) => `${activeTab}-${item._id}`}
              numColumns={3}
              contentContainerStyle={styles.catalogList}
              showsVerticalScrollIndicator={false}
              onEndReached={loadMore}
              onEndReachedThreshold={0.5}
              ListFooterComponent={
                (loading || loadingMore) ? 
                <ActivityIndicator size="large" color="#e50914" style={styles.loader} /> : null
              }
              ListEmptyComponent={
                !loading && mediaList.length === 0 ? (
                  <View style={styles.emptyCatalog}>
                    <Text style={styles.emptyText}>
                      No hay contenido disponible
                    </Text>
                  </View>
                ) : null
              }
            />
          )}
        </View>
      </View>

      {/* Players Modal (para episodios de series/animes) */}
      <Modal visible={showPlayer} animationType="slide" onRequestClose={() => setShowPlayer(false)}>
        <View style={styles.fullScreenModal}>
          <LinearGradient colors={['#1a1a2e', '#16213e']} style={styles.modalHeader}>
            <View style={styles.modalHeaderLeft}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {selectedMedia?.title}
              </Text>
              {currentPlayingEpisode && (
                <Text style={styles.episodeBadge}>
                  Ep {currentPlayingEpisode.episode_number}
                </Text>
              )}
            </View>
            <View style={styles.modalHeaderButtons}>
              <TouchableOpacity onPress={handleViewDetails} style={styles.detailsButton}>
                <Text style={styles.detailsButtonText}>
                  {selectedMedia?.type === 'movies' ? '🎬 Detalles' : '📺 Episodios'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setShowPlayer(false)} style={styles.closeButton}>
                <Text style={styles.closeButtonText}>✕</Text>
              </TouchableOpacity>
            </View>
          </LinearGradient>
          
          {loadingServers ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color="#e50914" />
              <Text style={styles.loadingText}>Cargando servidores...</Text>
            </View>
          ) : (
            <ScrollView style={styles.playerScrollView}>
              <Text style={styles.modalSectionTitle}>🎥 Servidores de Reproducción</Text>
              {players.map((item, index) => (
                <React.Fragment key={index}>
                  {renderEpisodeServerCard({ item })}
                </React.Fragment>
              ))}
              
              {downloads.length > 0 && (
                <>
                  <Text style={styles.modalSectionTitle}>⬇️ Descargas</Text>
                  {downloads.map((item, index) => (
                    <React.Fragment key={index}>
                      {renderEpisodeDownloadCard({ item })}
                    </React.Fragment>
                  ))}
                </>
              )}
              
              {players.length === 0 && downloads.length === 0 && (
                <View style={styles.emptyContainer}>
                  <Text style={styles.emptyText}>No hay servidores disponibles</Text>
                </View>
              )}
            </ScrollView>
          )}
        </View>
      </Modal>

      {/* Video Player Modal - Full Screen */}
      <Modal visible={!!selectedPlayerUrl} animationType="slide" onRequestClose={() => setSelectedPlayerUrl('')}>
        <View style={styles.fullVideoContainer}>
          <TouchableOpacity
            style={styles.exitFullscreenButton}
            onPress={() => setSelectedPlayerUrl('')}
          >
            <Text style={styles.exitFullscreenText}>← Salir</Text>
          </TouchableOpacity>
          <WebView
            source={{ uri: selectedPlayerUrl }}
            style={styles.fullWebview}
            allowsFullscreenVideo
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            javaScriptEnabled={true}
            domStorageEnabled={true}
          />
        </View>
      </Modal>

      {/* Details Modal (para series, animes y películas) */}
      <DetailsModal />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f0f1a',
  },
  mainLayout: {
    flex: 1,
    flexDirection: 'row',
  },
  leftMenu: {
    width: width * 0.28,
    backgroundColor: '#1a1a2e',
    paddingHorizontal: 12,
    paddingTop: 15,
  },
  searchSection: {
    flexDirection: 'row',
    marginTop: 20,
    marginBottom: 10,
    alignItems: 'center',
  },
  searchInput: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 8,
    padding: 10,
    color: '#fff',
    fontSize: 14,
    marginRight: 8,
  },
  searchButton: {
    backgroundColor: '#e50914',
    borderRadius: 8,
    padding: 10,
    justifyContent: 'center',
    alignItems: 'center',
    width: 44,
    marginRight: 8,
  },
  searchButtonText: {
    color: '#fff',
    fontSize: 18,
  },
  clearButton: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 8,
    padding: 10,
    justifyContent: 'center',
    alignItems: 'center',
    width: 44,
  },
  clearButtonText: {
    color: '#fff',
    fontSize: 16,
  },
  menuItems: {
    marginTop: 10,
  },
  menuItem: {
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 8,
    marginBottom: 8,
  },
  activeMenuItem: {
    backgroundColor: '#e50914',
  },
  menuItemText: {
    color: '#aaa',
    fontSize: 14,
    fontWeight: '500',
  },
  activeMenuItemText: {
    color: '#fff',
  },
  searchInfoContainer: {
    marginTop: 15,
    padding: 10,
    backgroundColor: 'rgba(229, 9, 20, 0.1)',
    borderRadius: 8,
    borderLeftWidth: 3,
    borderLeftColor: '#e50914',
  },
  searchInfoText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  searchResultCount: {
    color: '#aaa',
    fontSize: 11,
  },
  rightCatalog: {
    flex: 1,
    paddingHorizontal: 8,
  },
  catalogList: {
    paddingVertical: 12,
  },
  mediaCard: {
    flex: 1,
    margin: 6,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#1a1a2e',
    aspectRatio: 2/3,
  },
  posterImage: {
    width: '100%',
    height: '100%',
  },
  gradientOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 80,
  },
  mediaInfo: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    right: 8,
  },
  mediaTitle: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
    marginBottom: 3,
  },
  ratingContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  rating: {
    color: '#ffd700',
    fontSize: 10,
  },
  year: {
    color: '#ccc',
    fontSize: 10,
  },
  searchResultItem: {
    flexDirection: 'row',
    backgroundColor: '#1a1a2e',
    marginVertical: 5,
    marginHorizontal: 8,
    borderRadius: 10,
    overflow: 'hidden',
  },
  searchPoster: {
    width: 70,
    height: 105,
  },
  searchInfo: {
    flex: 1,
    padding: 10,
  },
  searchTitle: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  searchType: {
    color: '#e50914',
    fontSize: 11,
    marginBottom: 4,
  },
  searchRating: {
    color: '#ffd700',
    fontSize: 11,
  },
  loader: {
    paddingVertical: 20,
  },
  emptyCatalog: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 50,
  },
  emptyText: {
    color: '#888',
    fontSize: 14,
    textAlign: 'center',
  },
  fullScreenModal: {
    flex: 1,
    backgroundColor: '#0f0f1a',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    paddingTop: Platform.OS === 'android' ? 40 : 16,
  },
  modalHeaderLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalHeaderButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  modalTitle: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    flex: 1,
  },
  episodeBadge: {
    backgroundColor: '#e50914',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    color: '#fff',
    fontSize: 11,
    fontWeight: 'bold',
  },
  detailsButton: {
    backgroundColor: '#4caf50',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
  },
  detailsButtonText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeButtonText: {
    color: '#fff',
    fontSize: 18,
  },
  playerScrollView: {
    flex: 1,
    padding: 16,
  },
  modalSectionTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    marginTop: 16,
    marginBottom: 12,
  },
  playerCard: {
    backgroundColor: '#1a1a2e',
    padding: 14,
    borderRadius: 10,
    marginBottom: 10,
  },
  playerServer: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  playerQuality: {
    color: '#ffd700',
    fontSize: 13,
    marginTop: 4,
  },
  playerLang: {
    color: '#ccc',
    fontSize: 12,
    marginTop: 2,
  },
  downloadCard: {
    backgroundColor: '#2a2a3e',
    padding: 14,
    borderRadius: 10,
    marginBottom: 10,
  },
  downloadQuality: {
    color: '#4caf50',
    fontSize: 15,
    fontWeight: 'bold',
  },
  downloadLang: {
    color: '#ccc',
    fontSize: 12,
    marginTop: 2,
  },
  downloadServer: {
    color: '#888',
    fontSize: 11,
    marginTop: 2,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 50,
  },
  fullVideoContainer: {
    flex: 1,
    backgroundColor: '#000',
  },
  exitFullscreenButton: {
    position: 'absolute',
    top: Platform.OS === 'android' ? 40 : 10,
    left: 20,
    zIndex: 10,
    backgroundColor: 'rgba(0,0,0,0.7)',
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 20,
  },
  exitFullscreenText: {
    color: '#fff',
    fontSize: 14,
  },
  fullWebview: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: '#fff',
    marginTop: 10,
  },
  // Home Screen Styles
  homeContainer: {
    flex: 1,
    padding: 16,
  },
  sectionContainer: {
    marginBottom: 24,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  homeSectionTitle: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
  },
  clearHistoryText: {
    color: '#e50914',
    fontSize: 12,
  },
  continueCard: {
    flexDirection: 'row',
    backgroundColor: '#1a1a2e',
    borderRadius: 12,
    marginBottom: 12,
    padding: 12,
    alignItems: 'center',
  },
  continuePoster: {
    width: 70,
    height: 105,
    borderRadius: 8,
    marginRight: 12,
  },
  continueInfo: {
    flex: 1,
  },
  continueTitle: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  continueEpisode: {
    color: '#ffd700',
    fontSize: 11,
    marginBottom: 4,
  },
  continueType: {
    color: '#e50914',
    fontSize: 10,
    marginBottom: 4,
  },
  continueDate: {
    color: '#888',
    fontSize: 10,
  },
  continuePlayButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#e50914',
    justifyContent: 'center',
    alignItems: 'center',
  },
  playIcon: {
    color: '#fff',
    fontSize: 16,
  },
  emptyHistoryContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 60,
  },
  emptyHistoryIcon: {
    fontSize: 64,
    marginBottom: 16,
  },
  emptyHistoryTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  emptyHistoryText: {
    color: '#888',
    fontSize: 14,
    textAlign: 'center',
    paddingHorizontal: 32,
  },
  // Episodes Modal Styles
  episodesScrollView: {
    flex: 1,
  },
  episodesMainContainer: {
    flex: 1,
    padding: 16,
    paddingBottom: 30,
  },
  headerContainer: {
    flexDirection: 'row',
    marginBottom: 20,
    position: 'relative',
  },
  posterContainer: {
    width: 100,
    marginRight: 12,
  },
  smallPoster: {
    width: '100%',
    height: 150,
    borderRadius: 10,
  },
  infoHeader: {
    flex: 1,
  },
  serieTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    gap: 12,
  },
  ratingText: {
    color: '#ffd700',
    fontSize: 12,
  },
  yearText: {
    color: '#ccc',
    fontSize: 12,
  },
  certificationText: {
    color: '#e50914',
    fontSize: 12,
    fontWeight: 'bold',
  },
  descriptionText: {
    color: '#aaa',
    fontSize: 12,
    lineHeight: 16,
  },
  resumeInfo: {
    marginTop: 8,
    backgroundColor: 'rgba(229, 9, 20, 0.2)',
    padding: 8,
    borderRadius: 8,
    borderLeftWidth: 3,
    borderLeftColor: '#e50914',
  },
  resumeInfoText: {
    color: '#ffd700',
    fontSize: 11,
    fontWeight: 'bold',
  },
  closeButtonEpisode: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#e50914',
    justifyContent: 'center',
    alignItems: 'center',
  },
  // Estilos para servidores de película dentro del modal
  movieServersSection: {
    marginBottom: 20,
  },
  movieDownloadsSection: {
    marginBottom: 20,
  },
  movieServerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#1a1a2e',
    borderRadius: 12,
    marginBottom: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: '#2a2a3e',
  },
  movieServerCardContent: {
    flex: 1,
  },
  movieServerName: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 6,
  },
  movieServerBadges: {
    flexDirection: 'row',
    gap: 8,
  },
  movieServerQuality: {
    backgroundColor: '#e50914',
    color: '#fff',
    fontSize: 11,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
    overflow: 'hidden',
  },
  movieServerLang: {
    backgroundColor: '#4caf50',
    color: '#fff',
    fontSize: 11,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
    overflow: 'hidden',
  },
  movieServerPlayButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#e50914',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 12,
  },
  movieDownloadCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#2a2a3e',
    borderRadius: 12,
    marginBottom: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: '#3a3a4e',
  },
  movieDownloadCardContent: {
    flex: 1,
  },
  movieDownloadQuality: {
    color: '#4caf50',
    fontSize: 15,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  movieDownloadLang: {
    color: '#ccc',
    fontSize: 12,
    marginBottom: 2,
  },
  movieDownloadServer: {
    color: '#888',
    fontSize: 11,
  },
  movieDownloadButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#2196f3',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 12,
  },
  downloadIcon: {
    fontSize: 20,
  },
  loadingServersContainer: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  loadingServersText: {
    color: '#fff',
    marginTop: 10,
  },
  emptyServersContainer: {
    paddingVertical: 30,
    alignItems: 'center',
  },
  emptyServersText: {
    color: '#888',
    fontSize: 14,
  },
  seasonsContainer: {
    marginBottom: 20,
  },
  seasonsScroll: {
    flexDirection: 'row',
  },
  seasonButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#2a2a3e',
    borderRadius: 20,
    marginRight: 10,
  },
  activeSeasonButton: {
    backgroundColor: '#e50914',
  },
  seasonButtonText: {
    color: '#ccc',
    fontSize: 13,
  },
  activeSeasonText: {
    color: '#fff',
    fontWeight: 'bold',
  },
  episodesListContainer: {
    flex: 1,
  },
  episodesSectionTitle: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 12,
  },
  episodeCardVertical: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1a1a2e',
    borderRadius: 10,
    marginBottom: 8,
    padding: 12,
  },
  lastWatchedEpisode: {
    backgroundColor: 'rgba(229, 9, 20, 0.15)',
    borderWidth: 1,
    borderColor: '#e50914',
  },
  episodeNumberContainer: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#e50914',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  lastWatchedNumberContainer: {
    backgroundColor: '#ffd700',
  },
  episodeNumberText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  lastWatchedNumberText: {
    color: '#e50914',
  },
  episodeInfoVertical: {
    flex: 1,
  },
  episodeTitleVertical: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '500',
    marginBottom: 4,
  },
  episodeMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  episodeRuntimeVertical: {
    color: '#ffd700',
    fontSize: 11,
  },
  lastWatchedText: {
    color: '#ffd700',
  },
  lastWatchedBadge: {
    backgroundColor: '#e50914',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
  },
  lastWatchedBadgeText: {
    color: '#fff',
    fontSize: 9,
    fontWeight: 'bold',
  },
  episodePlayButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(229, 9, 20, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  lastWatchedPlayButton: {
    backgroundColor: '#e50914',
  },
  emptyEpisodesContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyEpisodesText: {
    color: '#888',
    fontSize: 14,
    textAlign: 'center',
  },
});

export default App;