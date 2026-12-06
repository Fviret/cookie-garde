# Cookie Garde — extension Chrome

Bloque les cookies des sites que vous visitez, liste les sites dont vous acceptez les cookies,
et vous laisse supprimer à la main les cookies indésirables.

## Installation

1. Ouvrez `chrome://extensions` dans Chrome.
2. Activez le **Mode développeur** (en haut à droite).
3. Cliquez sur **Charger l'extension non empaquetée** et choisissez ce dossier `cookie-garde`.
4. La page de gestion s'ouvre : cliquez sur **Accepter les sites déjà connus** si vous voulez rester
   connecté aux sites que vous utilisez déjà (sinon le blocage vous en déconnecte).

## Fonctionnement

- **Blocage par défaut** : l'extension pose une règle Chrome (`contentSettings`) qui interdit aux sites
  de déposer ou lire des cookies. Seuls les sites acceptés (sous-domaines compris) y échappent.
  Le blocage peut être désactivé : tous les sites sont alors acceptés sauf ceux bloqués manuellement.
- **Popup** (icône de l'extension) : statut du site courant, bouton Accepter / Bloquer, liste de ses
  cookies avec suppression un par un ou en bloc. Le badge indique le nombre de cookies (vert)
  ou ✕ (rouge) si le site est bloqué.
- **Page de gestion** (clic droit sur l'icône → Options) :
  - *Cookies stockés* : tous les cookies regroupés par site, recherche, filtre accepté/bloqué,
    suppression d'un cookie ou de tout un site ;
  - *Sites acceptés* : la liste blanche, ajout manuel d'un site ;
  - *Sites bloqués* : les sites visités dont les cookies ont été refusés, à accepter d'un clic.
- **Nettoyage automatique** (option) : efface immédiatement tout cookie posé par un site non accepté.

## Limites

- Le domaine d'un site est déduit par une heuristique (`www.exemple.co.uk` → `exemple.co.uk`),
  pas par la liste complète des suffixes publics.
- Accepter un site n'accepte pas les services tiers dont il dépend (ex. une connexion via un autre
  domaine) : acceptez aussi ce domaine depuis l'onglet *Sites bloqués* ou *Cookies stockés*.
- Après avoir changé la règle d'un site, rechargez la page pour l'appliquer.
- Les règles s'appliquent à la navigation normale, pas à la navigation privée.
