import './style.css'
import { verifyFrame } from './frame'
import { art } from './art'
import { Game } from './game'
import { installDebug } from './debug'

verifyFrame()

const canvas = document.getElementById('c') as HTMLCanvasElement
const game = new Game(canvas)
installDebug(game)
void art.load()
game.showTitle()
game.start()
