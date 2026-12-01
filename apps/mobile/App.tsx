import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { demoLeague } from '@uf/core';

const league = demoLeague();

export default function App() {
  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{league.name}</Text>
        <Text style={styles.sub}>
          {league.weekCount} weeks · first half {league.firstHalfWeeks} weeks · NFL, NHL, NBA, MLB
        </Text>
        <Text style={styles.heading}>Standings</Text>
        {league.standings.map((r, i) => (
          <View key={r.teamId} style={styles.row}>
            <Text style={styles.rank}>{i + 1}</Text>
            <Text style={styles.team}>{r.teamId}</Text>
            <Text style={styles.record}>
              {r.wins}-{r.losses}
              {r.ties ? `-${r.ties}` : ''}
            </Text>
            <Text style={styles.points}>{r.pointsFor.toFixed(1)}</Text>
          </View>
        ))}
      </ScrollView>
      <StatusBar style="auto" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  content: { padding: 16 },
  title: { fontSize: 24, fontWeight: '700' },
  sub: { color: '#666', marginTop: 4 },
  heading: { fontSize: 18, fontWeight: '600', marginTop: 24, marginBottom: 8 },
  row: { flexDirection: 'row', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#eee' },
  rank: { width: 28, color: '#666' },
  team: { flex: 1, fontWeight: '500' },
  record: { width: 60, textAlign: 'right' },
  points: { width: 70, textAlign: 'right', color: '#666' },
});
